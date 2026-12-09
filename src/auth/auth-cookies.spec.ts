import type { Response } from 'express';

import {
  ACCESS_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
  clearAuthCookies,
  getCookieValue,
  setAuthCookies,
} from './auth-cookies';

const DAY_MS = 24 * 60 * 60 * 1000;

const createResponse = () =>
  ({ cookie: jest.fn(), clearCookie: jest.fn() }) as unknown as Response & {
    cookie: jest.Mock;
    clearCookie: jest.Mock;
  };

describe('getCookieValue', () => {
  it('returns null when the request has no cookie header', () => {
    expect(getCookieValue({}, 'anything')).toBeNull();
    expect(getCookieValue({ headers: {} }, 'anything')).toBeNull();
  });

  it('parses a cookie from the header', () => {
    const request = { headers: { cookie: 'first=1; jxbidding_refresh_token=abc' } };

    expect(getCookieValue(request, REFRESH_TOKEN_COOKIE_NAME)).toBe('abc');
  });

  it('uses the first value when the header arrives as an array', () => {
    const request = {
      headers: { cookie: ['jxbidding_access_token=one', 'jxbidding_access_token=two'] },
    };

    expect(getCookieValue(request, ACCESS_TOKEN_COOKIE_NAME)).toBe('one');
  });

  it('returns null for an unknown cookie name', () => {
    expect(getCookieValue({ headers: { cookie: 'a=b' } }, 'missing')).toBeNull();
  });

  it('decodes URI-encoded values', () => {
    const request = { headers: { cookie: 'token=a%20b%3Dc' } };

    expect(getCookieValue(request, 'token')).toBe('a b=c');
  });

  it('skips malformed parts without an equals sign and empty keys', () => {
    const request = { headers: { cookie: 'flag; =empty; good=yes' } };

    expect(getCookieValue(request, 'good')).toBe('yes');
    expect(getCookieValue(request, 'flag')).toBeNull();
    expect(getCookieValue(request, '')).toBeNull();
  });
});

describe('setAuthCookies', () => {
  it('writes both auth cookies as httpOnly with the expected lifetimes', () => {
    const response = createResponse();

    setAuthCookies(response, { accessToken: 'access', refreshToken: 'refresh' }, true);

    expect(response.cookie).toHaveBeenCalledTimes(2);
    expect(response.cookie).toHaveBeenNthCalledWith(1, ACCESS_TOKEN_COOKIE_NAME, 'access', {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      path: '/',
      maxAge: DAY_MS,
    });
    expect(response.cookie).toHaveBeenNthCalledWith(2, REFRESH_TOKEN_COOKIE_NAME, 'refresh', {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      path: '/',
      maxAge: 30 * DAY_MS,
    });
  });

  it('falls back to SameSite=Lax when not running over HTTPS', () => {
    const response = createResponse();

    setAuthCookies(response, { accessToken: 'access', refreshToken: 'refresh' }, false);

    expect(response.cookie).toHaveBeenNthCalledWith(
      1,
      ACCESS_TOKEN_COOKIE_NAME,
      'access',
      expect.objectContaining({ sameSite: 'lax', secure: false }),
    );
    expect(response.cookie).toHaveBeenNthCalledWith(
      2,
      REFRESH_TOKEN_COOKIE_NAME,
      'refresh',
      expect.objectContaining({ sameSite: 'lax', secure: false }),
    );
  });
});

describe('clearAuthCookies', () => {
  it('clears both cookies with matching attributes and no maxAge', () => {
    const response = createResponse();

    clearAuthCookies(response, true);

    expect(response.clearCookie).toHaveBeenCalledTimes(2);
    expect(response.clearCookie).toHaveBeenNthCalledWith(1, ACCESS_TOKEN_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      path: '/',
    });
    expect(response.clearCookie).toHaveBeenNthCalledWith(2, REFRESH_TOKEN_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'none',
      secure: true,
      path: '/',
    });
  });

  it('uses SameSite=Lax when not running over HTTPS', () => {
    const response = createResponse();

    clearAuthCookies(response, false);

    expect(response.clearCookie).toHaveBeenNthCalledWith(
      1,
      ACCESS_TOKEN_COOKIE_NAME,
      expect.objectContaining({ sameSite: 'lax', secure: false }),
    );
  });
});
