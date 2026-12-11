import { InternalServerErrorException } from '@nestjs/common';
import { launchCopartBrowser } from './copart-browser-launcher';

jest.mock('puppeteer', () => ({ __esModule: true, default: { launch: jest.fn() } }));
jest.mock('puppeteer-core', () => ({ __esModule: true, default: { connect: jest.fn() } }));

const { default: puppeteer } = jest.requireMock('puppeteer') as { default: { launch: jest.Mock } };
const { default: puppeteerCore } = jest.requireMock('puppeteer-core') as {
  default: { connect: jest.Mock };
};

function createBrowser() {
  return { close: jest.fn().mockResolvedValue(undefined) };
}

function createContext(overrides: Record<string, unknown> = {}) {
  const release = jest.fn().mockResolvedValue(undefined);
  const context = {
    logger: { log: jest.fn(), warn: jest.fn() },
    config: {
      browserlessUrl: null as string | null,
      browserlessTimeoutMs: 30000,
      browserlessBlockAdsEnabled: false,
      browserlessStealthEnabled: false,
      scraperHeadless: true,
      proxyServer: null as string | null,
      useProxy: false,
    },
    browserlessCapacity: {
      acquire: jest.fn().mockResolvedValue(release),
      recordRateLimit: jest.fn().mockResolvedValue(undefined),
    },
    resolveBrowserlessTokenCandidates: jest.fn().mockReturnValue(['token-a']),
    releaseBrowserlessCapacityWhenClosed: jest.fn((browser, releaseCapacity) => {
      const close = browser.close.bind(browser);
      browser.close = async () => {
        try {
          return await close();
        } finally {
          await releaseCapacity();
        }
      };
      return browser;
    }),
    isBrowserlessRateLimitError: jest.fn().mockReturnValue(false),
    isBrowserlessAuthError: jest.fn().mockReturnValue(false),
  };
  return {
    context: {
      ...context,
      ...overrides,
      config: { ...context.config, ...((overrides.config as object) ?? {}) },
    },
    release,
  };
}

describe('launchCopartBrowser', () => {
  beforeEach(() => jest.clearAllMocks());

  it('launches a local browser when Browserless is not configured', async () => {
    const browser = createBrowser();
    puppeteer.launch.mockResolvedValue(browser);
    const { context } = createContext({
      config: { proxyServer: 'http://proxy:8080', useProxy: true },
    });

    const result = await launchCopartBrowser(context, 'C:/chrome.exe', 1280, 720);

    expect(result).toBe(browser);
    expect(puppeteer.launch).toHaveBeenCalledWith({
      headless: true,
      executablePath: 'C:/chrome.exe',
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--window-size=1280,720',
        '--proxy-server=http://proxy:8080',
      ],
    });
  });

  it('connects to Browserless with token, timeout and launch options', async () => {
    const browser = createBrowser();
    puppeteerCore.connect.mockResolvedValue(browser);
    const { context } = createContext({
      config: {
        browserlessUrl: 'wss://browserless.test',
        browserlessBlockAdsEnabled: true,
        browserlessStealthEnabled: true,
      },
      resolveBrowserlessTokenCandidates: jest.fn().mockReturnValue(['token-a']),
    });

    const result = await launchCopartBrowser(context, undefined, 1000, 800);

    expect(result).toBe(browser);
    expect(puppeteerCore.connect).toHaveBeenCalledTimes(1);
    const endpoint = new URL(puppeteerCore.connect.mock.calls[0][0].browserWSEndpoint);
    expect(endpoint.origin).toBe('wss://browserless.test');
    expect(endpoint.searchParams.get('token')).toBe('token-a');
    expect(endpoint.searchParams.get('timeout')).toBe('30000');
    expect(endpoint.searchParams.get('blockAds')).toBe('true');
    expect(JSON.parse(endpoint.searchParams.get('launch') ?? '{}')).toEqual({
      args: ['--window-size=1000,800'],
      stealth: true,
    });
    expect(context.logger.log).toHaveBeenCalledWith('Connected to Browserless remote browser');
  });

  it('connects without Browserless query parameters when they are disabled', async () => {
    const browser = createBrowser();
    puppeteerCore.connect.mockResolvedValue(browser);
    const { context } = createContext({
      config: {
        browserlessUrl: 'wss://grid.test/hub?api-key=secret',
        browserlessBlockAdsEnabled: true,
        browserlessStealthEnabled: true,
        browserlessAppendQueryParams: false,
      },
    });

    const result = await launchCopartBrowser(context, undefined, 1000, 800);

    expect(result).toBe(browser);
    expect(puppeteerCore.connect).toHaveBeenCalledTimes(1);
    const endpoint = new URL(puppeteerCore.connect.mock.calls[0][0].browserWSEndpoint);
    expect(endpoint.searchParams.get('api-key')).toBe('secret');
    expect(endpoint.searchParams.has('token')).toBe(false);
    expect(endpoint.searchParams.has('timeout')).toBe(false);
    expect(endpoint.searchParams.has('blockAds')).toBe(false);
    expect(JSON.parse(endpoint.searchParams.get('launch') ?? '{}')).toEqual({
      args: ['--window-size=1000,800'],
    });
  });

  it('acquires capacity for required Browserless sessions and releases it on close', async () => {
    const browser = createBrowser();
    puppeteerCore.connect.mockResolvedValue(browser);
    const { context, release } = createContext({
      config: { browserlessUrl: 'wss://browserless.test' },
    });

    const result = await launchCopartBrowser(context, undefined, 1000, 800, {
      dealerId: 'dealer-1',
      requireBrowserless: true,
    });

    expect(context.browserlessCapacity.acquire).toHaveBeenCalledWith('dealer-1');
    expect(context.releaseBrowserlessCapacityWhenClosed).toHaveBeenCalledWith(browser, release);
    await result.close();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('retries after a 429 and records the rate limit', async () => {
    jest.useFakeTimers();
    const browser = createBrowser();
    puppeteerCore.connect
      .mockRejectedValueOnce(new Error('429 Too Many Requests'))
      .mockResolvedValueOnce(browser);
    const { context } = createContext({
      config: { browserlessUrl: 'wss://browserless.test' },
      isBrowserlessRateLimitError: jest.fn().mockReturnValueOnce(true).mockReturnValue(false),
    });

    const pending = launchCopartBrowser(context, undefined, 1000, 800, {
      dealerId: 'dealer-1',
      requireBrowserless: true,
    });
    await jest.advanceTimersByTimeAsync(1000);
    const result = await pending;

    expect(result).toBe(browser);
    expect(puppeteerCore.connect).toHaveBeenCalledTimes(2);
    expect(context.browserlessCapacity.recordRateLimit).toHaveBeenCalledWith('dealer-1');
    expect(context.logger.warn).toHaveBeenCalledWith(expect.stringContaining('429'));
    jest.useRealTimers();
  });

  it('falls back to the next token candidate on an authentication error', async () => {
    const browser = createBrowser();
    puppeteerCore.connect
      .mockRejectedValueOnce(new Error('401 Unauthorized'))
      .mockResolvedValueOnce(browser);
    const { context } = createContext({
      config: { browserlessUrl: 'wss://browserless.test' },
      resolveBrowserlessTokenCandidates: jest.fn().mockReturnValue(['token-a', 'token-b']),
      isBrowserlessAuthError: jest.fn().mockReturnValueOnce(true).mockReturnValue(false),
    });

    const result = await launchCopartBrowser(context, undefined, 1000, 800);

    expect(result).toBe(browser);
    expect(puppeteerCore.connect).toHaveBeenCalledTimes(2);
    expect(
      new URL(puppeteerCore.connect.mock.calls[0][0].browserWSEndpoint).searchParams.get('token'),
    ).toBe('token-a');
    expect(
      new URL(puppeteerCore.connect.mock.calls[1][0].browserWSEndpoint).searchParams.get('token'),
    ).toBe('token-b');
  });

  it('throws an auth-specific error when Browserless is required and authentication fails', async () => {
    puppeteerCore.connect.mockRejectedValue(new Error('401 Unauthorized'));
    const { context } = createContext({
      config: { browserlessUrl: 'wss://browserless.test' },
      isBrowserlessAuthError: jest.fn().mockReturnValue(true),
    });

    await expect(
      launchCopartBrowser(context, undefined, 1000, 800, { requireBrowserless: true }),
    ).rejects.toThrow(InternalServerErrorException);
    await expect(
      launchCopartBrowser(context, undefined, 1000, 800, { requireBrowserless: true }),
    ).rejects.toThrow(/authentication error/);
  });

  it('throws when Browserless is required but not configured', async () => {
    const { context } = createContext();

    await expect(
      launchCopartBrowser(context, undefined, 1000, 800, { requireBrowserless: true }),
    ).rejects.toThrow(
      'Browserless live viewer is unavailable because BROWSERLESS_URL is not configured.',
    );
  });

  it('explains the missing browser when local launch fails without Browserless', async () => {
    puppeteer.launch.mockRejectedValue(new Error('Could not find Chrome (ver. 120)'));
    const { context } = createContext();

    await expect(launchCopartBrowser(context, undefined, 1000, 800)).rejects.toThrow(
      /No supported browser executable was found/,
    );
  });
});
