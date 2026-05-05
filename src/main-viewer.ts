import { randomUUID } from 'crypto';
import { config as loadDotenv } from 'dotenv';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { json, urlencoded } from 'express';
import type { Server } from 'http';

import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
import { HealthController } from './health.controller';
import { CopartLiveBrowserlessViewerService } from './modules/auction-accounts/copart-live-browserless-viewer.service';
import { ViewerAppModule } from './viewer-app.module';

loadDotenv();

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.create(ViewerAppModule);
  const bootstrapLogger = new Logger('ViewerBootstrap');
  const httpLogger = new Logger('ViewerHttp');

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
  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    const incomingRequestId = req.header('x-request-id')?.trim();
    const requestId = incomingRequestId || randomUUID();

    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const entry = JSON.stringify({
        event: 'http_request',
        requestId,
        method: req.method,
        path: req.originalUrl ?? req.url,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(1)),
        ip: req.ip,
        userAgent: req.header('user-agent')?.slice(0, 200) ?? null,
      });

      if (res.statusCode >= 500) {
        httpLogger.error(entry);
        return;
      }

      if (res.statusCode >= 400 || durationMs >= 1000) {
        httpLogger.warn(entry);
        return;
      }

      httpLogger.log(entry);
    });

    next();
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = configService.port;
  await app.listen(port, '0.0.0.0');

  const httpServer = app.getHttpServer() as Server;

  httpServer.on('upgrade', (req, socket, head) => {
    if (copartLiveBrowserlessViewerService.handleUpgrade(req, socket, head)) {
      return;
    }

    socket.destroy();
  });

  bootstrapLogger.log(JSON.stringify({
    event: 'viewer_app_started',
    port,
    environment: configService.nodeEnv,
    release: configService.appRelease,
    gitSha: configService.appGitSha ?? null,
    buildTimestamp: configService.appBuildTimestamp ?? null,
  }));
}

bootstrap();