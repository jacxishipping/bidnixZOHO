import { Logger } from '@nestjs/common';

/** Environment variables that MUST be set for the backend to function. */
const REQUIRED_ENV_VARS = [
  'DATABASE_URL',
  'JWT_SECRET',
  'AUCTION_CREDENTIALS_ENCRYPTION_KEY',
  'TARGET_LOGIN_URL',
  'DASHBOARD_URL',
] as const;

/** Environment variables that should be set but have safe defaults. */
const RECOMMENDED_ENV_VARS = [
  'REDIS_URL',
  'BROWSERLESS_URL',
] as const;

const PLACEHOLDER_HOSTS = new Set(['example.com', 'www.example.com']);

const validateRequiredUrl = (envName: 'TARGET_LOGIN_URL' | 'DASHBOARD_URL') => {
  const rawValue = process.env[envName]!;

  let parsed: URL;
  try {
    parsed = new URL(rawValue);
  } catch {
    throw new Error(`${envName} must be a valid absolute URL`);
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`${envName} must use http or https`);
  }

  if (PLACEHOLDER_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `${envName} is still set to the example.com placeholder. Configure the real Copart URL before starting the backend.`,
    );
  }
};

/**
 * Eagerly validates all required environment variables at startup.
 * Throws a clear, aggregated error message instead of letting
 * individual getters fail with cryptic runtime errors later.
 */
export function validateEnvironment(): void {
  const logger = new Logger('EnvironmentValidation');

  const missing = REQUIRED_ENV_VARS.filter((name) => !process.env[name]);

  if (missing.length > 0) {
    const message = `Missing required environment variable(s):\n${missing.map((v) => `  - ${v}`).join('\n')}`;
    logger.error(message);
    throw new Error(message);
  }

  const unset = RECOMMENDED_ENV_VARS.filter((name) => !process.env[name]);
  if (unset.length > 0) {
    logger.warn(
      `Recommended environment variable(s) not set (using defaults):\n${unset.map((v) => `  - ${v}`).join('\n')}`,
    );
  }

  // Validate minimum lengths for secrets
  const jwtSecret = process.env.JWT_SECRET!;
  if (jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }

  const encryptionKey = process.env.AUCTION_CREDENTIALS_ENCRYPTION_KEY!;
  if (encryptionKey.length < 32) {
    throw new Error('AUCTION_CREDENTIALS_ENCRYPTION_KEY must be at least 32 characters long');
  }

  validateRequiredUrl('TARGET_LOGIN_URL');
  validateRequiredUrl('DASHBOARD_URL');

  logger.log('All required environment variables are present');
}
