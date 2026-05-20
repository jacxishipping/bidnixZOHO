import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Produces a self-contained .next/standalone server with only the
  // minimal node_modules needed at runtime. Cuts the production image
  // size dramatically and is the recommended deploy target for Docker.
  // https://nextjs.org/docs/app/api-reference/config/next-config-js/output
  output: 'standalone',
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.INTERNAL_API_URL ?? 'http://backend:4000/api'}/:path*`,
      },
    ];
  },
};

// Sentry build-time wrapper. Source-map upload is enabled only when
// SENTRY_AUTH_TOKEN + SENTRY_ORG + SENTRY_PROJECT are set in CI; locally
// the wrapper still tunnels errors through /monitoring to avoid ad-blockers.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  tunnelRoute: '/monitoring',
  disableLogger: true,
  widenClientFileUpload: true,
});
