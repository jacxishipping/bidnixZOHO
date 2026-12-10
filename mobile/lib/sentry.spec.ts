import { initMobileSentry } from './sentry';

const mockInit = jest.fn();

jest.mock(
  '@sentry/react-native',
  () => ({
    init: (...args: unknown[]) => mockInit(...args),
  }),
  { virtual: true },
);

describe('initMobileSentry', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    delete process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT;
    delete process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE;
    delete process.env.EXPO_PUBLIC_APP_RELEASE;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('does nothing without a DSN', async () => {
    await initMobileSentry();

    expect(mockInit).not.toHaveBeenCalled();
  });

  it('initializes with defaults when only the DSN is set', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@sentry.example.com/1';

    await initMobileSentry();

    expect(mockInit).toHaveBeenCalledWith({
      dsn: 'https://key@sentry.example.com/1',
      environment: 'production',
      release: undefined,
      tracesSampleRate: 0.1,
      enableNative: true,
    });
  });

  it('honors environment, release and sample-rate overrides', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@sentry.example.com/1';
    process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT = 'staging';
    process.env.EXPO_PUBLIC_APP_RELEASE = 'bidnix-mobile-42';
    process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE = '0.5';

    await initMobileSentry();

    expect(mockInit).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'staging',
        release: 'bidnix-mobile-42',
        tracesSampleRate: 0.5,
      }),
    );
  });

  it('falls back to 0.1 when the sample rate is not a number', async () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://key@sentry.example.com/1';
    process.env.EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE = 'not-a-number';

    await initMobileSentry();

    expect(mockInit).toHaveBeenCalledWith(expect.objectContaining({ tracesSampleRate: 0.1 }));
  });
});
