import { Logger } from '@nestjs/common';

/** Environment variables that MUST be set for the backend to function. */
const BASE_REQUIRED_ENV_VARS = [
  'DATABASE_URL',
  'JWT_SECRET',
  'AUCTION_CREDENTIALS_ENCRYPTION_KEY',
  'TARGET_LOGIN_URL',
  'DASHBOARD_URL',
] as const;

const PRODUCTION_REQUIRED_ENV_VARS = ['REDIS_URL', 'BROWSERLESS_URL', 'BROWSERLESS_TOKEN'] as const;

/** Environment variables that should be set but have safe defaults. */
const RECOMMENDED_ENV_VARS = ['REDIS_URL', 'BROWSERLESS_URL'] as const;

const PLACEHOLDER_HOSTS = new Set(['example.com', 'www.example.com']);
const SUPPORTED_BROWSERLESS_CDP_PATHS = new Set([
  '/',
  '/chromium',
  '/chrome',
  '/stealth',
  '/chromium/stealth',
  '/chrome/stealth',
]);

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

const validateOptionalBrowserlessUrl = () => {
  const rawValue = process.env.BROWSERLESS_URL;

  if (!rawValue) {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawValue);
  } catch {
    throw new Error('BROWSERLESS_URL must be a valid absolute websocket URL');
  }

  if (!['ws:', 'wss:'].includes(parsed.protocol)) {
    throw new Error('BROWSERLESS_URL must use ws or wss');
  }

  if (process.env.NODE_ENV === 'production' && parsed.hostname === 'localhost') {
    throw new Error('BROWSERLESS_URL must not point to localhost in production');
  }

  if (!SUPPORTED_BROWSERLESS_CDP_PATHS.has(parsed.pathname)) {
    throw new Error(
      `BROWSERLESS_URL must use a Puppeteer/CDP Browserless path (${Array.from(SUPPORTED_BROWSERLESS_CDP_PATHS).join(', ')})`,
    );
  }
};

const validateOptionalPositiveInteger = (envName: 'BROWSERLESS_TIMEOUT_MS') => {
  const rawValue = process.env[envName];

  if (!rawValue) {
    return;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${envName} must be a positive integer`);
  }
};

/**
 * Eagerly validates all required environment variables at startup.
 * Throws a clear, aggregated error message instead of letting
 * individual getters fail with cryptic runtime errors later.
 */
export function validateEnvironment(): void {
  const logger = new Logger('EnvironmentValidation');

  const requiredEnvVars = [
    ...BASE_REQUIRED_ENV_VARS,
    ...(process.env.NODE_ENV === 'production' ? PRODUCTION_REQUIRED_ENV_VARS : []),
  ];
  const missing = requiredEnvVars.filter((name) => !process.env[name]);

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
  validateOptionalBrowserlessUrl();
  validateOptionalPositiveInteger('BROWSERLESS_TIMEOUT_MS');

  logger.log('All required environment variables are present');
}
