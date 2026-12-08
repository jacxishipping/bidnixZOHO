import type { CookieParam } from 'puppeteer';
import type { AuctionSessionState } from '../auction-accounts.service';

export type CopartMobileSessionCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  expirationDate?: number | null;
  hostOnly?: boolean;
  httpOnly?: boolean;
  secure?: boolean;
  session?: boolean;
  storeId?: string | null;
  sameSite?: CookieParam['sameSite'] | 'strict' | 'lax' | 'none' | 'no_restriction' | null;
};

export const formatCookieForExtensionSchema = (cookie: CookieParam): CopartMobileSessionCookie => {
  const expires =
    typeof cookie.expires === 'number' && cookie.expires > 0 ? cookie.expires : undefined;
  const isSessionCookie = expires === undefined || expires === -1;
  const domain = cookie.domain || '';
  const isHostOnly = Boolean(domain) && !domain.startsWith('.');

  let sameSiteValue: 'strict' | 'lax' | 'no_restriction' | null = null;
  if (cookie.sameSite) {
    const lower = cookie.sameSite.toLowerCase();
    if (lower === 'strict') sameSiteValue = 'strict';
    else if (lower === 'lax') sameSiteValue = 'lax';
    else if (lower === 'none' || lower === 'no_restriction') sameSiteValue = 'no_restriction';
  }

  return {
    domain: cookie.domain,
    expirationDate: isSessionCookie ? null : expires,
    hostOnly: isHostOnly,
    httpOnly: Boolean(cookie.httpOnly),
    name: cookie.name,
    path: cookie.path || '/',
    sameSite: sameSiteValue,
    secure: Boolean(cookie.secure),
    session: isSessionCookie,
    storeId: null,
    value: cookie.value,
  };
};

export const isCopartCookieDomain = (domain?: string | null): boolean => {
  const normalizedDomain = domain?.trim().replace(/^\./, '').toLowerCase() ?? '';

  return (
    normalizedDomain.length > 0 &&
    (normalizedDomain === 'copart.com' || normalizedDomain.endsWith('.copart.com'))
  );
};

export const getCookieDeduplicationKey = (
  cookie: Pick<CookieParam, 'domain' | 'path' | 'name'>,
): string =>
  [cookie.domain?.trim().toLowerCase() ?? '', cookie.path ?? '/', cookie.name]
    .map((value) => value || '')
    .join(':');

export const normalizeCopartCookies = (cookies: CookieParam[]): CookieParam[] => {
  const dedupedCookies = new Map<string, CookieParam>();

  for (const cookie of cookies) {
    if (!cookie?.name || typeof cookie.value !== 'string') {
      continue;
    }

    if (!isCopartCookieDomain(cookie.domain)) {
      continue;
    }

    dedupedCookies.set(getCookieDeduplicationKey(cookie), cookie);
  }

  return Array.from(dedupedCookies.values());
};

export const normalizeStoredCookieForPuppeteer = (
  cookie: AuctionSessionState['cookies'][number],
): CookieParam => {
  const puppeteerCookie = { ...cookie };
  delete puppeteerCookie.expirationDate;
  delete puppeteerCookie.hostOnly;
  delete puppeteerCookie.session;
  delete puppeteerCookie.storeId;

  const expires =
    typeof cookie.expires === 'number'
      ? cookie.expires
      : typeof cookie.expirationDate === 'number'
        ? cookie.expirationDate
        : -1;
  const sameSite =
    cookie.sameSite === 'strict'
      ? 'Strict'
      : cookie.sameSite === 'lax'
        ? 'Lax'
        : cookie.sameSite === 'no_restriction' || cookie.sameSite === 'none'
          ? 'None'
          : cookie.sameSite;

  return {
    ...puppeteerCookie,
    expires: cookie.session ? -1 : expires,
    ...(sameSite ? { sameSite } : {}),
  } as CookieParam;
};

export const buildCookieHeader = (cookies: CookieParam[]): string =>
  normalizeCopartCookies(cookies)
    .filter((cookie) => Boolean(cookie.name) && typeof cookie.value === 'string')
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
