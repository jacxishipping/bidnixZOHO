import { config as loadDotenv } from 'dotenv';
loadDotenv();

// Sentry must be initialised before any module that might throw is loaded.
import { initSentry } from './common/sentry/sentry.bootstrap';
initSentry({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
  release: process.env.APP_RELEASE ?? process.env.APP_GIT_SHA ?? 'unknown',
  tracesSampleRate: Number.parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1') || 0.1,
});

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { json, urlencoded } from 'express';
import type { Server } from 'http';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
import { SentryExceptionFilter } from './common/sentry/sentry-exception.filter';
import { applySecurity } from './common/security/security.middleware';
import { RedisIoAdapter } from './common/websocket/redis-io.adapter';
import { PrismaService } from './database/prisma.service';
import { CopartLiveBrowserlessViewerService } from './modules/auction-accounts/copart-live-browserless-viewer.service';
import { CopartLiveProxyService } from './modules/auction-accounts/copart-live-proxy.service';

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.enableShutdownHooks();
  app.useLogger(app.get(PinoLogger));
  await app.get(PrismaService).enableShutdownHooks(app);

  const configService = app.get(AppConfigService);
  const copartLiveBrowserlessViewerService = app.get(CopartLiveBrowserlessViewerService);

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (copartLiveBrowserlessViewerService.handleRequest(req, res)) {
      return;
    }

    next();
  });

  app.enableCors({
    origin: configService.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id'],
    credentials: true,
  });

  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  // Helmet sets the full battery of security headers (CSP, HSTS, COOP,
  // nosniff, frameguard, etc.). pino-http already handles request logging.
  applySecurity(app, { mode: 'api' });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new SentryExceptionFilter(app.getHttpAdapter()));

  // OpenAPI / Swagger. JSON is consumed by the generated frontend & mobile
  // TypeScript clients (see shared/api-client/README.md). UI is opt-out via
  // DISABLE_SWAGGER=true in production.
  if (process.env.DISABLE_SWAGGER !== 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('JXBidding API')
      .setDescription('REST + WebSocket API surface for the JXBidding platform.')
      .setVersion(configService.appRelease ?? '0.0.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { persistAuthorization: true },
    });
  }

  const isLambdaRuntime =
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) || process.env.DEPLOYMENT_TARGET === 'lambda';

  // Socket.IO + Copart upgrade proxies need a long-lived Node process.
  // Skip them on Lambda (HTTP API / Function URL / Web Adapter) and run
  // live bidding + workers on ECS/Fargate or the Docker/k8s worker instead.
  if (!isLambdaRuntime) {
    const ioAdapter = new RedisIoAdapter(app);
    await ioAdapter.connectToRedis();
    app.useWebSocketAdapter(ioAdapter);
  }

  const port = configService.port;
  await app.listen(port, '0.0.0.0');

  if (!isLambdaRuntime) {
    const httpServer = app.getHttpServer() as Server;
    const copartLiveProxyService = app.get(CopartLiveProxyService);

    httpServer.on('upgrade', (req, socket, head) => {
      if (copartLiveBrowserlessViewerService.handleUpgrade(req, socket, head)) {
        return;
      }

      copartLiveProxyService.handleUpgrade(req, socket, head);
    });
  }

  const logger = app.get(PinoLogger);
  logger.log(
    {
      event: 'app_started',
      port,
      environment: configService.nodeEnv,
      release: configService.appRelease,
      gitSha: configService.appGitSha ?? null,
      buildTimestamp: configService.appBuildTimestamp ?? null,
      deploymentTarget: isLambdaRuntime ? 'lambda' : 'server',
    },
    'Bootstrap',
  );
}

bootstrap();
