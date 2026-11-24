/**
 * AWS Lambda entrypoint for the NestJS HTTP API.
 *
 * Packages the Express adapter behind API Gateway (HTTP API / REST) or a
 * Function URL via @codegenie/serverless-express. WebSocket upgrades, Copart
 * live proxy, BullMQ workers, and cron stay off this process — run those on
 * ECS/Fargate (or the existing k8s/Docker worker) with main-worker.ts.
 *
 * Set QUEUE_WORKERS_ENABLED=false and SCHEDULER_ENABLED=false on the
 * function. Prefer the container image in Dockerfile.lambda for Prisma +
 * native deps; this zip-oriented handler is the lighter alternative.
 */
import { config as loadDotenv } from 'dotenv';
loadDotenv();

process.env.QUEUE_WORKERS_ENABLED = process.env.QUEUE_WORKERS_ENABLED ?? 'false';
process.env.SCHEDULER_ENABLED = process.env.SCHEDULER_ENABLED ?? 'false';
process.env.DEPLOYMENT_TARGET = process.env.DEPLOYMENT_TARGET ?? 'lambda';

import { initSentry } from './common/sentry/sentry.bootstrap';
initSentry({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
  release: process.env.APP_RELEASE ?? process.env.APP_GIT_SHA ?? 'unknown',
  tracesSampleRate: Number.parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1') || 0.1,
});

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Handler } from 'aws-lambda';
import { configure as serverlessExpress } from '@codegenie/serverless-express';
import express, { json, urlencoded } from 'express';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
import { SentryExceptionFilter } from './common/sentry/sentry-exception.filter';
import { applySecurity } from './common/security/security.middleware';
import { PrismaService } from './database/prisma.service';

let cachedHandler: Handler | undefined;

async function createServer(): Promise<Handler> {
  validateEnvironment();

  const expressApp = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(expressApp), {
    bufferLogs: true,
  });
  app.useLogger(app.get(PinoLogger));
  await app.get(PrismaService).enableShutdownHooks(app);

  const configService = app.get(AppConfigService);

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

  if (process.env.DISABLE_SWAGGER !== 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('JXBidding API')
      .setDescription('REST API surface for the JXBidding platform (Lambda).')
      .setVersion(configService.appRelease ?? '0.0.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'jwt')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.init();

  const logger = app.get(PinoLogger);
  logger.log(
    {
      event: 'lambda_app_ready',
      environment: configService.nodeEnv,
      release: configService.appRelease,
      gitSha: configService.appGitSha ?? null,
      deploymentTarget: 'lambda',
    },
    'LambdaBootstrap',
  );

  return serverlessExpress({ app: expressApp });
}

export const handler: Handler = async (event, context, callback) => {
  // Reuse the Nest app across warm invocations.
  context.callbackWaitsForEmptyEventLoop = false;

  if (!cachedHandler) {
    cachedHandler = await createServer();
  }

  return cachedHandler(event, context, callback);
};
