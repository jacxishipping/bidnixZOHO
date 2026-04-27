import { randomUUID } from 'crypto';
import { config as loadDotenv } from 'dotenv';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';

import { AppModule } from './app.module';
import { AppConfigService } from './config/app-config.service';
import { validateEnvironment } from './config/validate-env';

loadDotenv();

async function bootstrap() {
  validateEnvironment();

  const app = await NestFactory.create(AppModule);

  const configService = app.get(AppConfigService);

  app.enableCors({
    origin: configService.corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    credentials: false,
  });

  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  const http = app.getHttpAdapter().getInstance();
  http.disable('x-powered-by');
  app.use((req, res, next) => {
    const incomingRequestId = req.header('x-request-id')?.trim();
    const requestId = incomingRequestId || randomUUID();

    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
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
}

bootstrap();
