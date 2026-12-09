import { getBrowserlessDiagnostics } from './copart-browserless-diagnostics';

const originalFetch = global.fetch;
const originalBrowserlessToken = process.env.BROWSERLESS_TOKEN;
const originalTokenAlias = process.env.TOKEN;

let fetchMock: jest.Mock;

const createContext = (
  overrides: Partial<{
    browserlessUrl: string | null;
    getBrowserlessToken: () => string;
  }> = {},
) => ({
  browserlessUrl: 'wss://production-sfo.browserless.io',
  getBrowserlessToken: () => 'secret-token-1234',
  ...overrides,
});

describe('getBrowserlessDiagnostics', () => {
  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    delete process.env.BROWSERLESS_TOKEN;
    delete process.env.TOKEN;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalBrowserlessToken === undefined) {
      delete process.env.BROWSERLESS_TOKEN;
    } else {
      process.env.BROWSERLESS_TOKEN = originalBrowserlessToken;
    }
    if (originalTokenAlias === undefined) {
      delete process.env.TOKEN;
    } else {
      process.env.TOKEN = originalTokenAlias;
    }
  });

  it('skips the probe when no browserless URL is configured', async () => {
    const result = await getBrowserlessDiagnostics(createContext({ browserlessUrl: null }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      browserlessUrl: null,
      browserlessOrigin: null,
      tokenSource: 'missing',
      tokenConfigured: false,
      tokenPreview: null,
      probe: { status: 'skipped', httpStatus: null, endpoint: null },
    });
  });

  it('reports a successful auth probe', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    const result = await getBrowserlessDiagnostics(createContext());

    expect(result).toMatchObject({
      browserlessUrl: 'wss://production-sfo.browserless.io',
      browserlessOrigin: 'https://production-sfo.browserless.io',
      tokenConfigured: true,
      probe: {
        status: 'ok',
        httpStatus: 200,
        endpoint: 'https://production-sfo.browserless.io/json/version',
      },
    });
    expect(result.tokenPreview).not.toContain('secret-token-1234');
    expect(String(fetchMock.mock.calls[0][0])).toContain('/json/version');
    expect(String(fetchMock.mock.calls[0][0])).toContain('token=secret-token-1234');
  });

  it('reports rejected credentials on 401', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 });

    const result = await getBrowserlessDiagnostics(createContext());

    expect(result).toMatchObject({
      probe: { status: 'auth_failed', httpStatus: 401 },
      tokenConfigured: true,
    });
  });

  it('reports unavailable for other HTTP failures', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });

    const result = await getBrowserlessDiagnostics(createContext());

    expect(result.probe).toMatchObject({
      status: 'unavailable',
      httpStatus: 503,
      message: expect.stringContaining('503'),
    });
  });

  it('reports probe errors when the request throws', async () => {
    fetchMock.mockRejectedValue(new Error('connection refused'));

    const result = await getBrowserlessDiagnostics(createContext());

    expect(result.probe).toMatchObject({
      status: 'error',
      httpStatus: null,
      message: expect.stringContaining('connection refused'),
    });
  });

  it('treats a throwing token resolver as unconfigured', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    const result = await getBrowserlessDiagnostics(
      createContext({
        getBrowserlessToken: () => {
          throw new Error('token unavailable');
        },
      }),
    );

    expect(result.tokenConfigured).toBe(false);
    expect(result.tokenPreview).toBeNull();
  });

  it.each([
    ['BROWSERLESS_TOKEN', { BROWSERLESS_TOKEN: 'token-a' }],
    ['TOKEN', { TOKEN: 'token-b' }],
    ['default-fallback', {}],
  ])('reports token source %s', async (expectedSource, env) => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 });
    Object.assign(process.env, env);

    const result = await getBrowserlessDiagnostics(createContext());

    expect(result.tokenSource).toBe(expectedSource);
  });
});
