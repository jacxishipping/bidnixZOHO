import { config as loadDotenv } from 'dotenv';
loadDotenv();

import { initSentryFromEnvironment } from './common/sentry/sentry.bootstrap';
initSentryFromEnvironment();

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
