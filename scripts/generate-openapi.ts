/**
 * Emits the backend OpenAPI document to shared/api-client/openapi.json
 * without listening on a port or touching the database.
 *
 * The Nest application is created (DI graph instantiated) but never
 * initialised, so onModuleInit hooks - Prisma connect, Redis adapters,
 * queue workers - do not run. Swagger only needs controller metadata.
 */
import { config as loadDotenv } from 'dotenv';
loadDotenv();

import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { AppModule } from '../src/app.module';
import { buildSwaggerConfig } from '../src/config/swagger';

const ensureEnvDefaults = (): void => {
  process.env.NODE_ENV ??= 'development';
  process.env.DATABASE_URL ??= 'postgresql://openapi:openapi@localhost:5432/openapi';
  process.env.JWT_SECRET ??= 'openapi-generation-secret-at-least-32-chars';
  process.env.AUCTION_CREDENTIALS_ENCRYPTION_KEY ??=
    'openapi-generation-encryption-key-at-least-32-chars';
  process.env.TARGET_LOGIN_URL ??= 'https://www.copart.com/login';
  process.env.DASHBOARD_URL ??= 'https://www.copart.com/dashboard';
};

async function main(): Promise<void> {
  ensureEnvDefaults();

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api');

  const document = SwaggerModule.createDocument(app, buildSwaggerConfig('0.0.0'));
  const outputPath = resolve(__dirname, '../shared/api-client/openapi.json');

  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`Wrote OpenAPI document to ${outputPath}`);

  // Do not await app.close(): providers with lazy Redis connections would
  // keep the event loop alive. Nothing was initialised, so exit directly.
  process.exit(0);
}

void main();
