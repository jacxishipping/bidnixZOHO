'use strict';

// URL and cookie guards shared by the Electron main process. Kept free of
// Electron imports so they can be tested with plain Node.

function isAllowedNavigation(targetUrl, allowedOrigin) {
  try {
    const parsed = new URL(targetUrl);
    return parsed.origin === allowedOrigin;
  } catch {
    return false;
  }
}

function resolveAppUrl(targetUrl, appUrl) {
  try {
    return new URL(targetUrl, appUrl).toString();
  } catch {
    return null;
  }
}

function summarizeTargetUrl(value) {
  try {
    const parsed = new URL(value);
    return {
      host: parsed.host,
      path: parsed.pathname,
      hasQuery: Boolean(parsed.search),
    };
  } catch {
    return {
      host: null,
      path: null,
      hasQuery: false,
    };
  }
}

function isCopartCookieDomain(domain, parsedRoot) {
  const normalizedDomain = String(domain || '')
    .trim()
    .replace(/^\./, '')
    .toLowerCase();
  const rootHost = parsedRoot.hostname.replace(/^\./, '').toLowerCase();

  if (!normalizedDomain) {
    return rootHost.endsWith('copart.com');
  }

  return normalizedDomain === 'copart.com' || normalizedDomain.endsWith('.copart.com');
}

function getAuctionCookieKey(cookie, fallbackDomain) {
  return [
    String(cookie.domain || fallbackDomain || '')
      .trim()
      .toLowerCase(),
    String(cookie.path || '/'),
    String(cookie.name || ''),
  ].join(':');
}

function dedupeAuctionCookies(cookies, parsedRoot) {
  const dedupedCookies = new Map();
  const fallbackDomain = `.${parsedRoot.hostname.replace('www.', '')}`;

  for (const cookie of cookies) {
    if (!cookie || typeof cookie.name !== 'string' || typeof cookie.value !== 'string') {
      continue;
    }

    const resolvedDomain =
      typeof cookie.domain === 'string' && cookie.domain ? cookie.domain : fallbackDomain;

    if (!isCopartCookieDomain(resolvedDomain, parsedRoot)) {
      continue;
    }

    dedupedCookies.set(getAuctionCookieKey({ ...cookie, domain: resolvedDomain }, fallbackDomain), {
      ...cookie,
      domain: resolvedDomain,
    });
  }

  return Array.from(dedupedCookies.values());
}

function normalizeAuctionCookies(cookies, _cookieHeader, parsedRoot) {
  if (Array.isArray(cookies) && cookies.length > 0) {
    return dedupeAuctionCookies(
      cookies.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        domain: typeof cookie.domain === 'string' && cookie.domain ? cookie.domain : undefined,
        path: typeof cookie.path === 'string' && cookie.path ? cookie.path : '/',
        expires:
          typeof cookie.expirationDate === 'number'
            ? cookie.expirationDate
            : typeof cookie.expires === 'number'
              ? cookie.expires
              : undefined,
        secure: typeof cookie.secure === 'boolean' ? cookie.secure : true,
        httpOnly: Boolean(cookie.httpOnly),
        sameSite: typeof cookie.sameSite === 'string' ? cookie.sameSite : undefined,
      })),
      parsedRoot,
    );
  }

  return [];
}

function toElectronSameSite(sameSite) {
  switch (String(sameSite || '').toLowerCase()) {
    case 'strict':
      return 'strict';
    case 'lax':
      return 'lax';
    case 'none':
      return 'no_restriction';
    default:
      return 'unspecified';
  }
}

function getCookieUrl(cookie, parsedRoot) {
  let hostname = String(cookie.domain || '')
    .trim()
    .replace(/^\./, '');
  if (!hostname) {
    hostname = parsedRoot.hostname.replace(/^\./, '');
  }

  // If domain is .copart.com or copart.com, ensure hostname is www.copart.com or copart.com
  // so set() accepts both domain-scoped and host-specific cookies without URL mismatched host error
  const scheme = cookie.secure === false ? 'http' : 'https';
  const pathname = cookie.path?.startsWith('/') ? cookie.path : `/${cookie.path || ''}`;
  return `${scheme}://${hostname}${pathname}`;
}

function isAllowedCopartHost(hostname) {
  const normalized = String(hostname || '').toLowerCase();
  return normalized === 'copart.com' || normalized.endsWith('.copart.com');
}

function isAllowedAuctionUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'copart.com' ||
      host.endsWith('.copart.com') ||
      host === 'hcaptcha.com' ||
      host.endsWith('.hcaptcha.com')
    );
  } catch {
    return false;
  }
}

module.exports = {
  isAllowedNavigation,
  resolveAppUrl,
  summarizeTargetUrl,
  isCopartCookieDomain,
  getAuctionCookieKey,
  dedupeAuctionCookies,
  normalizeAuctionCookies,
  toElectronSameSite,
  getCookieUrl,
  isAllowedCopartHost,
  isAllowedAuctionUrl,
};
