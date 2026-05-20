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
import { CopartLiveBrowserlessViewerService } from './modules/auction-accounts/copart-live-browserless-viewer.service';
import { CopartLiveProxyService } from './modules/auction-accounts/copart-live-proxy.service';

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));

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
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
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

  // Multi-replica Socket.IO fan-out via Redis pub/sub. Connecting before
  // listen() so the gateway picks up the adapter on first upgrade.
  const ioAdapter = new RedisIoAdapter(app);
  await ioAdapter.connectToRedis();
  app.useWebSocketAdapter(ioAdapter);

  const port = configService.port;
  await app.listen(port, '0.0.0.0');

  const httpServer = app.getHttpServer() as Server;
  const copartLiveProxyService = app.get(CopartLiveProxyService);

  httpServer.on('upgrade', (req, socket, head) => {
    if (copartLiveBrowserlessViewerService.handleUpgrade(req, socket, head)) {
      return;
    }

    copartLiveProxyService.handleUpgrade(req, socket, head);
  });

  const logger = app.get(PinoLogger);
  logger.log({
    event: 'app_started',
    port,
    environment: configService.nodeEnv,
    release: configService.appRelease,
    gitSha: configService.appGitSha ?? null,
    buildTimestamp: configService.appBuildTimestamp ?? null,
  }, 'Bootstrap');
}

bootstrap();
