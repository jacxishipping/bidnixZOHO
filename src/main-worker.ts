import { config as loadDotenv } from 'dotenv';
loadDotenv();

import { initSentry } from './common/sentry/sentry.bootstrap';
initSentry({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
  release: process.env.APP_RELEASE ?? process.env.APP_GIT_SHA ?? 'unknown',
  tracesSampleRate: Number.parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1') || 0.1,
});

process.env.QUEUE_WORKERS_ENABLED = process.env.QUEUE_WORKERS_ENABLED ?? 'true';
process.env.SCHEDULER_ENABLED = process.env.SCHEDULER_ENABLED ?? 'true';

import { NestFactory } from '@nestjs/core';
import { Logger as PinoLogger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));

  const configService = app.get(AppConfigService);
  const logger = app.get(PinoLogger);
  logger.log(
    {
      event: 'worker_started',
      environment: configService.nodeEnv,
      release: configService.appRelease,
      gitSha: configService.appGitSha ?? null,
      buildTimestamp: configService.appBuildTimestamp ?? null,
    },
    'WorkerBootstrap',
  );

  const shutdown = async (signal: NodeJS.Signals) => {
    logger.log({ event: 'worker_shutdown', signal }, 'WorkerBootstrap');
    await app.close();
    process.exit(0);
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

void bootstrap();
