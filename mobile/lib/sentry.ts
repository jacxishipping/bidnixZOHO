/**
 * Mobile Sentry init — kept as a soft dependency.
 *
 * To enable:
 *   1. cd mobile && npx expo install @sentry/react-native
 *   2. Add to app.json plugins:
 *        ["@sentry/react-native/expo", { "url": "https://sentry.io/" }]
 *   3. Set EXPO_PUBLIC_SENTRY_DSN in EAS / .env
 *   4. Rebuild the dev client (managed workflow can't add native modules OTA).
 *
 * Until then this file is a no-op so the bundle still works.
 */
export async function initMobileSentry(): Promise<void> {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;

  try {
    // Dynamic require so Metro does not fail if the package isn't installed yet.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Sentry = require('@sentry/react-native');

    Sentry.init({
      dsn,
      environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? 'production',
      release: process.env.EXPO_PUBLIC_APP_RELEASE,
      tracesSampleRate: Number.parseFloat(
        process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? '0.1',
      ) || 0.1,
      enableNative: true,
    });
  } catch {
    // @sentry/react-native not installed — silently skip.
  }
}
