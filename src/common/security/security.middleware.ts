import helmet from 'helmet';
import type { INestApplication } from '@nestjs/common';

export interface SecurityOptions {
  /**
   * The viewer app proxies third-party (Copart) HTML/JS, so we must
   * disable CSP and COEP entirely. The API on the other hand benefits
   * from Helmet's strict defaults (it never serves HTML).
   */
  mode: 'api' | 'viewer-proxy';
}

/**
 * Applies Helmet with environment-aware defaults plus a couple of
 * legacy headers we still want set explicitly.
 *
 * Helmet covers: X-Content-Type-Options, Referrer-Policy, X-DNS-Prefetch-Control,
 * X-Download-Options, X-Permitted-Cross-Domain-Policies, Strict-Transport-Security,
 * Cross-Origin-Opener-Policy, Cross-Origin-Resource-Policy, Origin-Agent-Cluster,
 * and (when enabled) Content-Security-Policy + Cross-Origin-Embedder-Policy.
 */
export function applySecurity(app: INestApplication, opts: SecurityOptions): void {
  if (opts.mode === 'viewer-proxy') {
    app.use(
      helmet({
        // Proxied third-party HTML breaks under strict CSP/COEP.
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
        crossOriginResourcePolicy: false,
        // Iframing must be allowed for the live-viewer to embed back into the app.
        frameguard: false,
      }),
    );
    return;
  }

  app.use(
    helmet({
      // The API does not serve HTML, so the strictest CSP is safe.
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false, // breaks CORS for legitimate XHR callers
      // HSTS is honoured behind the ingress (which terminates TLS).
      hsts: { maxAge: 60 * 60 * 24 * 365, includeSubDomains: true, preload: false },
    }),
  );
}
