import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';

const isDev = process.env.NODE_ENV !== 'production';
const isVercel = process.env.VERCEL === '1';

const getAbsoluteUrlOrigin = (value: string | undefined) => {
  if (!value || value.startsWith('/')) {
    return null;
  }

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

const apiRewriteBaseUrl =
  process.env.INTERNAL_API_URL?.trim() ||
  process.env.NEXT_PUBLIC_API_URL?.trim() ||
  (isDev ? 'http://localhost:4000/api' : '');
const apiRewriteOrigin = getAbsoluteUrlOrigin(apiRewriteBaseUrl);
const viewerRewriteBaseUrl = process.env.VIEWER_INTERNAL_API_URL?.trim() || '';
const viewerRewriteOrigin = getAbsoluteUrlOrigin(viewerRewriteBaseUrl);
const cspConnectOrigins = Array.from(
  new Set(
    [
      getAbsoluteUrlOrigin(process.env.NEXT_PUBLIC_API_URL),
      getAbsoluteUrlOrigin(process.env.INTERNAL_API_URL),
      getAbsoluteUrlOrigin(process.env.VIEWER_INTERNAL_API_URL),
    ].filter((origin): origin is string => Boolean(origin)),
  ),
);

// Pragmatic CSP: Next App Router emits inline bootstrap scripts/styles, so
// 'unsafe-inline' is unavoidable without a nonce middleware. Everything else
// is locked to 'self' plus the few third parties we actually call.
const cspDirectives: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    "'unsafe-inline'",
    // Next.js dev tooling uses eval; production builds do not.
    ...(isDev ? ["'unsafe-eval'"] : []),
    'https://*.sentry.io',
    'https://*.hcaptcha.com',
  ],
  // Inline styles are heavily used in dynamically fetched remote proxy pages
  'style-src': ["'self'", "'unsafe-inline'", 'https:', 'http:', 'data:'],
  'img-src': ["'self'", 'data:', 'blob:', 'https:', 'http:'],
  'font-src': ["'self'", 'data:', 'https:', 'http:'],
  'frame-src': ["'self'", 'https://*.hcaptcha.com'],
  'connect-src': [
    "'self'",
    ...(isDev ? ['ws:', 'http:'] : []),
    ...cspConnectOrigins,
    'https://*.sentry.io',
    'https://*.ingest.sentry.io',
    'https://*.hcaptcha.com',
  ],
  'frame-ancestors': ["'self'", 'https://*.hcaptcha.com'],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'object-src': ["'none'"],
  'upgrade-insecure-requests': [],
};

const contentSecurityPolicy = Object.entries(cspDirectives)
  .map(([key, vals]) => (vals.length ? `${key} ${vals.join(' ')}` : key))
  .join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ['127.0.0.1', 'localhost', '10.5.0.2'],
  // Vercel manages the Next.js runtime itself. Keep standalone output for
  // Docker/self-hosted builds only so Vercel can use its native Next adapter.
  ...(isVercel ? {} : { output: 'standalone' as const }),
  async redirects() {
    return [
      {
        source: '/live-auction',
        destination: '/live-bidding',
        permanent: false,
      },
      {
        source: '/live-auctions',
        destination: '/live-bidding',
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/api/auction-accounts/copart-live/proxy/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: contentSecurityPolicy.replace(
              "frame-ancestors 'self' https://*.hcaptcha.com",
              "frame-ancestors 'self'",
            ),
          },
        ],
      },
    ];
  },
  async rewrites() {
    if (!apiRewriteBaseUrl || !apiRewriteOrigin) {
      return [];
    }

    const rewrites = [];

    if (viewerRewriteBaseUrl && viewerRewriteOrigin) {
      const viewerBase = viewerRewriteBaseUrl.replace(/\/$/, '');
      rewrites.push(
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer-session/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer-session/:path*`,
        },
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer-frame/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer-frame/:path*`,
        },
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer-status/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer-status/:path*`,
        },
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer-interaction/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer-interaction/:path*`,
        },
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer-ws/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer-ws/:path*`,
        },
        {
          source: '/api/auction-accounts/copart-live/browserless-viewer/:path*',
          destination: `${viewerBase}/auction-accounts/copart-live/browserless-viewer/:path*`,
        },
      );
    }

    rewrites.push({
      source: '/api/:path*',
      destination: `${apiRewriteBaseUrl.replace(/\/$/, '')}/:path*`,
    });

    return rewrites;
  },
};

// Sentry build-time wrapper. Source-map upload is enabled only when
// SENTRY_AUTH_TOKEN + SENTRY_ORG + SENTRY_PROJECT are set in CI; locally
// the wrapper still tunnels errors through /monitoring to avoid ad-blockers.
// When the Sentry env isn't fully configured (typical for PR builds and
// local dev), skip the wrapper entirely so the build log isn't polluted
// with "No auth token provided" warnings.
const sentryConfigured = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT,
);

export default sentryConfigured
  ? withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      silent: !process.env.CI,
      tunnelRoute: '/monitoring',
      disableLogger: true,
      widenClientFileUpload: true,
    })
  : nextConfig;
