jest.mock('@sentry/node', () => ({ init: jest.fn() }));

type SentryModule = typeof import('./sentry.bootstrap');

describe('sentry bootstrap', () => {
  const envKeys = [
    'SENTRY_DSN',
    'SENTRY_ENVIRONMENT',
    'APP_RELEASE',
    'APP_GIT_SHA',
    'SENTRY_TRACES_SAMPLE_RATE',
    'NODE_ENV',
  ] as const;
  const originalEnv: Record<string, string | undefined> = {};

  beforeAll(() => {
    for (const key of envKeys) originalEnv[key] = process.env[key];
  });

  afterAll(() => {
    for (const key of envKeys) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    for (const key of envKeys) delete process.env[key];
  });

  const loadModule = async (): Promise<{ module: SentryModule; init: jest.Mock }> => {
    const sentryModule = (await import('./sentry.bootstrap')) as SentryModule;
    const sentry = (await import('@sentry/node')) as unknown as { init: jest.Mock };
    return { module: sentryModule, init: sentry.init };
  };

  it('does nothing when no DSN is configured', async () => {
    const { module, init } = await loadModule();

    expect(
      module.initSentry({ environment: 'test', release: '1.0.0', tracesSampleRate: 0.5 }),
    ).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it('initializes Sentry once with the provided options', async () => {
    const { module, init } = await loadModule();

    expect(
      module.initSentry({
        dsn: 'https://key@sentry.example.com/1',
        environment: 'production',
        release: '2.0.0',
        tracesSampleRate: 0.25,
      }),
    ).toBe(true);
    expect(init).toHaveBeenCalledWith({
      dsn: 'https://key@sentry.example.com/1',
      environment: 'production',
      release: '2.0.0',
      tracesSampleRate: 0.25,
    });

    expect(
      module.initSentry({
        dsn: 'https://key@sentry.example.com/2',
        environment: 'staging',
        release: '3.0.0',
        tracesSampleRate: 1,
      }),
    ).toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
  });

  it('reads configuration from the environment', async () => {
    process.env.SENTRY_DSN = 'https://env@sentry.example.com/2';
    process.env.SENTRY_ENVIRONMENT = 'staging';
    process.env.APP_RELEASE = '4.5.6';
    process.env.SENTRY_TRACES_SAMPLE_RATE = '0.4';
    const { module, init } = await loadModule();

    expect(module.initSentryFromEnvironment()).toBe(true);

    expect(init).toHaveBeenCalledWith({
      dsn: 'https://env@sentry.example.com/2',
      environment: 'staging',
      release: '4.5.6',
      tracesSampleRate: 0.4,
    });
  });

  it('falls back to NODE_ENV, unknown release and a default sample rate', async () => {
    process.env.SENTRY_DSN = 'https://env@sentry.example.com/3';
    process.env.NODE_ENV = 'test';
    delete process.env.APP_GIT_SHA;
    process.env.SENTRY_TRACES_SAMPLE_RATE = 'not-a-number';
    const { module, init } = await loadModule();

    module.initSentryFromEnvironment();

    expect(init).toHaveBeenCalledWith({
      dsn: 'https://env@sentry.example.com/3',
      environment: 'test',
      release: 'unknown',
      tracesSampleRate: 0.1,
    });
  });
});
