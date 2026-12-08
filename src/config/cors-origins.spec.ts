import { resolveCorsOrigins } from './cors-origins';

describe('resolveCorsOrigins', () => {
  const originalCorsOrigins = process.env.CORS_ORIGINS;

  afterEach(() => {
    if (originalCorsOrigins === undefined) {
      delete process.env.CORS_ORIGINS;
    } else {
      process.env.CORS_ORIGINS = originalCorsOrigins;
    }
  });

  it('reflects any origin outside production when unset', () => {
    delete process.env.CORS_ORIGINS;

    expect(resolveCorsOrigins('development')).toBe(true);
  });

  it('disables CORS in production when unset', () => {
    delete process.env.CORS_ORIGINS;

    expect(resolveCorsOrigins('production')).toBe(false);
  });

  it('only treats a wildcard as permissive outside production', () => {
    process.env.CORS_ORIGINS = '*';

    expect(resolveCorsOrigins('development')).toBe(true);
    expect(resolveCorsOrigins('production')).toBe(false);
  });

  it('returns a trimmed allowlist', () => {
    process.env.CORS_ORIGINS = 'https://app.example.com, https://admin.example.com';

    expect(resolveCorsOrigins('production')).toEqual([
      'https://app.example.com',
      'https://admin.example.com',
    ]);
  });
});
