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

export { Sentry };
