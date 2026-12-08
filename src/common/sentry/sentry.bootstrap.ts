import * as Sentry from '@sentry/node';

let initialized = false;

/**
 * Initialise Sentry for the NestJS process.
 *
 * No-op if `SENTRY_DSN` is unset, so dev/local runs without the env
 * var get zero Sentry overhead.
 */
export function initSentry(opts: {
  dsn?: string;
  environment: string;
  release: string;
  tracesSampleRate: number;
}): boolean {
  if (initialized || !opts.dsn) {
    return initialized;
  }

  Sentry.init({
    dsn: opts.dsn,
    environment: opts.environment,
    release: opts.release,
    tracesSampleRate: opts.tracesSampleRate,
  });

  initialized = true;
  return true;
}

/**
 * Initialise Sentry from the standard environment variables.
 * Import this module before any module that might throw during startup.
 */
export function initSentryFromEnvironment(): boolean {
  return initSentry({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release: process.env.APP_RELEASE ?? process.env.APP_GIT_SHA ?? 'unknown',
    tracesSampleRate: Number.parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1') || 0.1,
  });
}

export { Sentry };
