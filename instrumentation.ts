// Next.js calls register() once per runtime (Node or Edge) at startup.
// We import the matching Sentry config so SSR/edge errors are captured.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config');
  }
}
