import fs from 'node:fs';
import path from 'node:path';

import { parse } from 'dotenv';
import { defineConfig } from 'prisma/config';

type EnvValues = Record<string, string>;

function readEnvFile(fileName: string): EnvValues {
  const filePath = path.resolve(process.cwd(), fileName);

  if (!fs.existsSync(filePath)) {
    return {};
  }

  return parse(fs.readFileSync(filePath));
}

function firstDefinedValue(...values: Array<string | undefined>): string | undefined {
  return values
    .map((value) => value?.trim())
    .find((value): value is string => Boolean(value));
}

function resolveDatabaseUrl(): string {
  const localEnv = readEnvFile('.env');
  const dockerEnv = readEnvFile('.env.docker');

  return (
    firstDefinedValue(
      process.env.DATABASE_URL,
      localEnv.DATABASE_URL,
      dockerEnv.DATABASE_URL,
      dockerEnv.DOCKER_DATABASE_URL,
    ) ??
    `postgresql://${encodeURIComponent(dockerEnv.POSTGRES_USER ?? 'postgres')}:${encodeURIComponent(dockerEnv.POSTGRES_PASSWORD ?? 'postgres')}@127.0.0.1:5432/${dockerEnv.POSTGRES_DB ?? 'auction_management'}?schema=public`
  );
}

const databaseUrl = resolveDatabaseUrl();

process.env.DATABASE_URL = databaseUrl;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'ts-node --project tsconfig.backend.json prisma/seed.ts',
  },
  datasource: {
    url: databaseUrl,
  },
});