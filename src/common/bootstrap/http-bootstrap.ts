import { INestApplication, ValidationPipe } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';

import { AppConfigService } from '../../config/app-config.service';
import { buildSwaggerConfig } from '../../config/swagger';

import { SentryExceptionFilter } from '../sentry/sentry-exception.filter';
import { applySecurity, SecurityOptions } from '../security/security.middleware';

export const API_ALLOWED_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Request-Id',
  'Idempotency-Key',
];

export const VIEWER_ALLOWED_HEADERS = ['Content-Type', 'Authorization', 'X-Request-Id'];

export interface ConfigureHttpAppOptions {
  securityMode: SecurityOptions['mode'];
  /** Defaults to API_ALLOWED_HEADERS. */
  allowedHeaders?: string[];
  /** Enable the Swagger UI + JSON document. Defaults to false. */
  enableSwagger?: boolean;
  /** Overrides the OpenAPI description when Swagger is enabled. */
  swaggerDescription?: string;
}

/**
 * Shared HTTP bootstrap for the API, viewer and Lambda entrypoints.
 * Keeps CORS, body limits, proxy trust, security headers, validation,
 * exception handling and Swagger wiring in one place.
 */
export function configureHttpApp(
  app: INestApplication,
  configService: AppConfigService,
  options: ConfigureHttpAppOptions,
): void {
  app.enableCors({
    origin: configService.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: options.allowedHeaders ?? API_ALLOWED_HEADERS,
    exposedHeaders: ['X-Request-Id'],
    credentials: true,
  });

  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  http.set('trust proxy', configService.trustProxy);
  applySecurity(app, { mode: options.securityMode });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new SentryExceptionFilter(app.getHttpAdapter()));

  if (options.enableSwagger && process.env.DISABLE_SWAGGER !== 'true') {
    const document = SwaggerModule.createDocument(
      app,
      buildSwaggerConfig(configService.appRelease, options.swaggerDescription),
    );
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { persistAuthorization: true },
    });
  }
}
