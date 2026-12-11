import { Logger } from '@nestjs/common';
import { validateEnvironment } from './validate-env';

describe('validateEnvironment', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  const setProductionEnv = (overrides: Record<string, string | undefined> = {}) => {
    process.env = { ...originalEnv };
    Object.assign(process.env, {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/bidnix',
      JWT_SECRET: 'j'.repeat(32),
      JWT_REFRESH_SECRET: 'r'.repeat(32),
      AUCTION_CREDENTIALS_ENCRYPTION_KEY: 'e'.repeat(64),
      TARGET_USERNAME: 'copart-user',
      TARGET_PASSWORD: 'copart-pass',
      TARGET_LOGIN_URL: 'https://copart.example.com/login',
      DASHBOARD_URL: 'https://copart.example.com/dashboard',
      REDIS_URL: 'redis://localhost:6379',
      BROWSERLESS_URL: 'wss://chrome.browserless.io',
      BROWSERLESS_TOKEN: 'browserless-token',
      CORS_ORIGINS: 'https://app.example.com',
      AUTH_COOKIE_SECURE: 'true',
      TRUST_PROXY: '1',
    });

    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  };

  it('accepts an explicit CORS allowlist in production', () => {
    setProductionEnv();

    expect(() => validateEnvironment()).not.toThrow();
  });

  it('rejects a wildcard CORS origin in production', () => {
    setProductionEnv({ CORS_ORIGINS: '*' });

    expect(() => validateEnvironment()).toThrow(/CORS_ORIGINS/);
  });

  it('rejects a missing CORS allowlist in production', () => {
    setProductionEnv({ CORS_ORIGINS: undefined });

    expect(() => validateEnvironment()).toThrow(/CORS_ORIGINS/);
  });

  it('rejects malformed or non-origin CORS entries', () => {
    setProductionEnv({ CORS_ORIGINS: 'app.example.com' });
    expect(() => validateEnvironment()).toThrow(/absolute URL/);

    setProductionEnv({ CORS_ORIGINS: 'https://app.example.com/api' });
    expect(() => validateEnvironment()).toThrow(/origin only/);
  });

  it('rejects insecure auth cookies in production', () => {
    setProductionEnv({ AUTH_COOKIE_SECURE: 'false' });

    expect(() => validateEnvironment()).toThrow(/AUTH_COOKIE_SECURE/);
  });

  it('warns when TRUST_PROXY is not configured in production', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    setProductionEnv({ TRUST_PROXY: undefined });

    validateEnvironment();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('TRUST_PROXY'));
  });

  it('allows a wildcard CORS origin outside production', () => {
    setProductionEnv({ NODE_ENV: 'development', CORS_ORIGINS: '*' });

    expect(() => validateEnvironment()).not.toThrow();
  });

  it('accepts a grid hub CDP path for Browserless', () => {
    setProductionEnv({ BROWSERLESS_URL: 'wss://grid.example.com/hub?project-id=1' });

    expect(() => validateEnvironment()).not.toThrow();
  });

  it('rejects unsupported Browserless CDP paths', () => {
    setProductionEnv({ BROWSERLESS_URL: 'wss://grid.example.com/not-a-cdp-path' });

    expect(() => validateEnvironment()).toThrow(/Puppeteer\/CDP Browserless path/);
  });
});
