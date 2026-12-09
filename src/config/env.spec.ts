import { getOptionalEnv, getPort, getRequiredEnv, initializeEnvironment } from './env';

describe('env helpers', () => {
  const originalPort = process.env.PORT;

  afterEach(() => {
    if (originalPort === undefined) {
      delete process.env.PORT;
    } else {
      process.env.PORT = originalPort;
    }
  });

  it('returns a required variable when present', () => {
    process.env.BIDNIX_TEST_REQUIRED = 'value';
    try {
      expect(getRequiredEnv('BIDNIX_TEST_REQUIRED')).toBe('value');
    } finally {
      delete process.env.BIDNIX_TEST_REQUIRED;
    }
  });

  it('throws for a missing required variable', () => {
    delete process.env.BIDNIX_TEST_REQUIRED;

    expect(() => getRequiredEnv('BIDNIX_TEST_REQUIRED')).toThrow(
      'Missing required environment variable: BIDNIX_TEST_REQUIRED',
    );
  });

  it('returns the fallback for an unset optional variable', () => {
    delete process.env.BIDNIX_TEST_OPTIONAL;

    expect(getOptionalEnv('BIDNIX_TEST_OPTIONAL', 'fallback')).toBe('fallback');
  });

  it('defaults the port to 4000', () => {
    delete process.env.PORT;

    expect(getPort()).toBe(4000);
  });

  it('parses a configured port', () => {
    process.env.PORT = '5050';

    expect(getPort()).toBe(5050);
  });

  it.each(['0', '-1', 'abc', '3.5'])('rejects an invalid port (%s)', (value) => {
    process.env.PORT = value;

    expect(() => getPort()).toThrow(`Invalid PORT value: ${value}`);
  });

  it('initializes the environment idempotently', () => {
    expect(() => {
      initializeEnvironment();
      initializeEnvironment();
    }).not.toThrow();
  });
});
