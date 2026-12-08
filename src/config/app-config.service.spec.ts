import { AppConfigService } from './app-config.service';

describe('AppConfigService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  const createConfig = (env: Record<string, string>) => {
    process.env = { ...originalEnv };
    delete process.env.AUTH_COOKIE_SECURE;
    delete process.env.CORS_ORIGINS;
    delete process.env.TRUST_PROXY;
    Object.assign(process.env, env);

    return new AppConfigService();
  };

  describe('authCookieSecure', () => {
    it('defaults to secure in production', () => {
      expect(createConfig({ NODE_ENV: 'production' }).authCookieSecure).toBe(true);
    });

    it('defaults to insecure outside production', () => {
      expect(createConfig({ NODE_ENV: 'development' }).authCookieSecure).toBe(false);
    });

    it('honors an explicit override', () => {
      expect(
        createConfig({ NODE_ENV: 'production', AUTH_COOKIE_SECURE: 'false' }).authCookieSecure,
      ).toBe(false);
      expect(
        createConfig({ NODE_ENV: 'development', AUTH_COOKIE_SECURE: 'true' }).authCookieSecure,
      ).toBe(true);
    });
  });

  describe('corsOrigins', () => {
    it('returns the allowlist in production', () => {
      const config = createConfig({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://app.example.com',
      });

      expect(config.corsOrigins).toEqual(['https://app.example.com']);
    });

    it('does not reflect arbitrary origins in production', () => {
      expect(createConfig({ NODE_ENV: 'production', CORS_ORIGINS: '*' }).corsOrigins).toBe(false);
      expect(createConfig({ NODE_ENV: 'production' }).corsOrigins).toBe(false);
    });

    it('stays permissive for local development', () => {
      expect(createConfig({ NODE_ENV: 'development', CORS_ORIGINS: '*' }).corsOrigins).toBe(true);
    });
  });

  describe('trustProxy', () => {
    it('defaults to false', () => {
      expect(createConfig({}).trustProxy).toBe(false);
    });

    it('parses booleans, hop counts, and subnet lists', () => {
      expect(createConfig({ TRUST_PROXY: 'true' }).trustProxy).toBe(true);
      expect(createConfig({ TRUST_PROXY: 'false' }).trustProxy).toBe(false);
      expect(createConfig({ TRUST_PROXY: '2' }).trustProxy).toBe(2);
      expect(createConfig({ TRUST_PROXY: 'loopback, 10.0.0.0/8' }).trustProxy).toBe(
        'loopback, 10.0.0.0/8',
      );
    });
  });
});
