import type { CookieOptions, Request, Response } from 'express';

export const ACCESS_TOKEN_COOKIE_NAME = 'jxbidding_access_token';
export const REFRESH_TOKEN_COOKIE_NAME = 'jxbidding_refresh_token';

const ACCESS_TOKEN_COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const REFRESH_TOKEN_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const parseCookieHeader = (cookieHeader: string | undefined) => {
  if (!cookieHeader) {
    return {} as Record<string, string>;
  }

  return cookieHeader
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .reduce<Record<string, string>>((cookies, part) => {
      const separatorIndex = part.indexOf('=');

      if (separatorIndex === -1) {
        return cookies;
      }

      const key = part.slice(0, separatorIndex).trim();
      const value = part.slice(separatorIndex + 1).trim();

      if (key) {
        cookies[key] = decodeURIComponent(value);
      }

      return cookies;
    }, {});
};

const buildCookieOptions = (secure: boolean, maxAge: number): CookieOptions => ({
  httpOnly: true,
  // SameSite=None is required when the browser calls the backend directly from a
  // different origin (e.g. NEXT_PUBLIC_API_URL set to the Render service URL instead
  // of going through the Next.js /api proxy).  SameSite=None requires Secure, so we
  // fall back to Lax in plain-HTTP (development) environments where Secure is false.
  sameSite: secure ? 'none' : 'lax',
  secure,
  path: '/',
  maxAge,
});

export const getCookieValue = (
  request: Request | { headers?: Record<string, string | string[] | undefined> },
  name: string,
) => {
  const cookieHeader = request.headers?.cookie;
  const normalizedCookieHeader = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;
  return parseCookieHeader(normalizedCookieHeader)[name] ?? null;
};

export const setAuthCookies = (
  response: Response,
  tokens: { accessToken: string; refreshToken: string },
  secure: boolean,
) => {
  response.cookie(
    ACCESS_TOKEN_COOKIE_NAME,
    tokens.accessToken,
    buildCookieOptions(secure, ACCESS_TOKEN_COOKIE_MAX_AGE_MS),
  );
  response.cookie(
    REFRESH_TOKEN_COOKIE_NAME,
    tokens.refreshToken,
    buildCookieOptions(secure, REFRESH_TOKEN_COOKIE_MAX_AGE_MS),
  );
};

export const clearAuthCookies = (response: Response, secure: boolean) => {
  response.clearCookie(ACCESS_TOKEN_COOKIE_NAME, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
  });
  response.clearCookie(REFRESH_TOKEN_COOKIE_NAME, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
  });
};
