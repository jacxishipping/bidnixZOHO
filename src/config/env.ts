import { config as loadEnv } from 'dotenv';

let hasLoadedEnvironment = false;

function ensureEnvironmentLoaded() {
  if (hasLoadedEnvironment) {
    return;
  }

  loadEnv();
  hasLoadedEnvironment = true;
}

export function getRequiredEnv(name: string): string {
  ensureEnvironmentLoaded();

  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function getOptionalEnv(name: string, fallback?: string): string | undefined {
  ensureEnvironmentLoaded();
  return process.env[name] ?? fallback;
}

export function getPort(): number {
  const portValue = getOptionalEnv('PORT', '4000') ?? '4000';
  const port = Number(portValue);

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid PORT value: ${portValue}`);
  }

  return port;
}

export function initializeEnvironment() {
  ensureEnvironmentLoaded();
}
