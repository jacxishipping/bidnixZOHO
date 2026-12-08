import { config as loadDotenv } from 'dotenv';
loadDotenv();

import { initSentryFromEnvironment } from './common/sentry/sentry.bootstrap';
initSentryFromEnvironment();

import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'http';
import { Logger as PinoLogger } from 'nestjs-pino';

import { configureHttpApp, VIEWER_ALLOWED_HEADERS } from './common/bootstrap/http-bootstrap';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';
import { CopartLiveBrowserlessViewerService } from './modules/auction-accounts/copart-live-browserless-viewer.service';
import { ViewerAppModule } from './viewer-app.module';

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.create(ViewerAppModule, { bufferLogs: true });
  app.useLogger(app.get(PinoLogger));

  const configService = app.get(AppConfigService);
  const copartLiveBrowserlessViewerService = app.get(CopartLiveBrowserlessViewerService);

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (copartLiveBrowserlessViewerService.handleRequest(req, res)) {
      return;
    }

    next();
  });

  // Viewer proxies third-party HTML/JS — a strict CSP would break it.
  configureHttpApp(app, configService, {
    securityMode: 'viewer-proxy',
    allowedHeaders: VIEWER_ALLOWED_HEADERS,
  });

  const port = configService.port;
  await app.listen(port, '0.0.0.0');

  const httpServer = app.getHttpServer() as Server;

  httpServer.on('upgrade', (req, socket, head) => {
    if (copartLiveBrowserlessViewerService.handleUpgrade(req, socket, head)) {
      return;
    }

    socket.destroy();
  });

  const logger = app.get(PinoLogger);
  logger.log(
    {
      event: 'viewer_app_started',
      port,
      environment: configService.nodeEnv,
      release: configService.appRelease,
      gitSha: configService.appGitSha ?? null,
      buildTimestamp: configService.appBuildTimestamp ?? null,
    },
    'ViewerBootstrap',
  );
}

bootstrap();
