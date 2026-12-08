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

import { initSentryFromEnvironment } from './common/sentry/sentry.bootstrap';
initSentryFromEnvironment();

import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import type { Handler } from 'aws-lambda';
import { configure as serverlessExpress } from '@codegenie/serverless-express';
import express from 'express';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { configureHttpApp } from './common/bootstrap/http-bootstrap';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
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

  configureHttpApp(app, configService, {
    securityMode: 'api',
    enableSwagger: true,
    swaggerDescription: 'REST API surface for the JXBidding platform (Lambda).',
  });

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
