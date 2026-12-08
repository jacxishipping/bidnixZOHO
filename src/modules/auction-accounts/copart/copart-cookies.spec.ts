import {
  buildCookieHeader,
  formatCookieForExtensionSchema,
  normalizeCopartCookies,
  normalizeStoredCookieForPuppeteer,
} from './copart-cookies';

describe('copart-cookies', () => {
  const copartCookie = {
    name: 'session',
    value: 'abc',
    domain: '.copart.com',
    path: '/',
  };

  it('keeps only Copart cookies and deduplicates by domain, path and name', () => {
    const cookies = normalizeCopartCookies([
      copartCookie,
      { ...copartCookie, value: 'newer' },
      { name: 'other', value: 'x', domain: 'example.com', path: '/' },
      { name: 'invalid', value: undefined as unknown as string, domain: '.copart.com' },
    ]);

    expect(cookies).toHaveLength(1);
    expect(cookies[0]?.value).toBe('newer');
  });

  it('builds a cookie header from normalized Copart cookies', () => {
    expect(
      buildCookieHeader([
        { name: 'a', value: '1', domain: 'copart.com', path: '/' },
        { name: 'b', value: '2', domain: 'copart.com', path: '/g2' },
        { name: 'c', value: '3', domain: 'example.com', path: '/' },
      ]),
    ).toBe('a=1; b=2');
  });

  it('converts a persistent cookie into the extension schema', () => {
    expect(
      formatCookieForExtensionSchema({
        name: 'persist',
        value: 'v',
        domain: '.copart.com',
        path: '/',
        expires: 1_800_000_000,
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      }),
    ).toMatchObject({
      expirationDate: 1_800_000_000,
      hostOnly: false,
      httpOnly: true,
      sameSite: 'lax',
      secure: true,
      session: false,
    });
  });

  it('marks a cookie without expiry as a session cookie', () => {
    expect(
      formatCookieForExtensionSchema({ name: 'session', value: 'v', domain: 'copart.com' }),
    ).toMatchObject({ expirationDate: null, session: true, path: '/' });
  });

  it('restores expiry and sameSite when normalizing a stored cookie for Puppeteer', () => {
    const stored = formatCookieForExtensionSchema({
      name: 'persist',
      value: 'v',
      domain: '.copart.com',
      expires: 1_800_000_000,
      sameSite: 'Strict',
    });

    expect(normalizeStoredCookieForPuppeteer(stored)).toMatchObject({
      expires: 1_800_000_000,
      sameSite: 'Strict',
    });
  });

  it('forces session cookies to expire with the browser session', () => {
    const stored = formatCookieForExtensionSchema({
      name: 'session',
      value: 'v',
      domain: '.copart.com',
    });

    expect(normalizeStoredCookieForPuppeteer(stored)).toMatchObject({ expires: -1 });
  });
});
