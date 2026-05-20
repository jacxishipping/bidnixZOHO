// Sentry Node SDK init for the Next.js server runtime (App Router SSR,
// route handlers, etc.). Uses the same DSN as the client by default but
// can be overridden via SENTRY_DSN for server-only DSNs.
import * as Sentry from '@sentry/nextjs';

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    release: process.env.APP_RELEASE ?? process.env.NEXT_PUBLIC_APP_RELEASE,
    tracesSampleRate: Number.parseFloat(
      process.env.SENTRY_TRACES_SAMPLE_RATE ?? '0.1',
    ) || 0.1,
  });
}
