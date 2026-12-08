import { config as loadDotenv } from 'dotenv';
loadDotenv();

// Sentry must be initialised before any module that might throw is loaded.
import { initSentryFromEnvironment } from './common/sentry/sentry.bootstrap';
initSentryFromEnvironment();

import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'http';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { configureHttpApp } from './common/bootstrap/http-bootstrap';
import { RedisIoAdapter } from './common/websocket/redis-io.adapter';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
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

  // Helmet sets the full battery of security headers (CSP, HSTS, COOP,
  // nosniff, frameguard, etc.). pino-http already handles request logging.
  // OpenAPI JSON is consumed by the generated frontend & mobile TypeScript
  // clients (see shared/api-client/README.md); the UI is opt-out via
  // DISABLE_SWAGGER=true in production.
  configureHttpApp(app, configService, { securityMode: 'api', enableSwagger: true });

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
