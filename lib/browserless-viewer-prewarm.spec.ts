import {
  buildBrowserlessViewerPrewarmKey,
  consumeStoredBrowserlessViewerSession,
  getPendingBrowserlessViewerPrewarm,
  getStoredBrowserlessViewerSession,
  startBrowserlessViewerPrewarm,
  type BrowserlessViewerSessionSnapshot,
} from './browserless-viewer-prewarm';

const STORAGE_PREFIX = 'browserless-viewer-prewarm:';
const MAX_AGE_MS = 2 * 60 * 1000;

const snapshot = (
  overrides: Partial<BrowserlessViewerSessionSnapshot> = {},
): BrowserlessViewerSessionSnapshot => ({
  accountId: 'acc-1',
  dealerId: 'dealer-1',
  platform: 'copart',
  targetUrl: 'https://www.copart.com/lot/123',
  lotNumber: '123',
  vehicleId: null,
  loginMode: 'cached',
  cookieExpiresAt: null,
  viewerSessionId: 'viewer-1',
  viewerDevtoolsPath: '/devtools',
  viewerWebSocketPath: '/ws',
  viewerFramePath: '/frame',
  viewerInteractionPath: '/interaction',
  viewerStatusPath: '/status',
  viewerDebuggerVersion: '1.0',
  ...overrides,
});

const storeSession = (cacheKey: string, value: unknown) => {
  window.sessionStorage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(value));
};

describe('browserless viewer prewarm', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    delete window.__browserlessViewerPrewarmPending;
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('builds normalized cache keys', () => {
    expect(buildBrowserlessViewerPrewarmKey(' acc-1 ', ' https://lot ', '42')).toBe(
      'acc-1::https://lot::42',
    );
    expect(buildBrowserlessViewerPrewarmKey('acc-1', 'https://lot')).toBe('acc-1::https://lot::');
  });

  it('returns null when nothing is stored', () => {
    expect(getStoredBrowserlessViewerSession('missing')).toBeNull();
  });

  it('drops stored sessions older than the max age', () => {
    storeSession('k', { ...snapshot(), cachedAtMs: Date.now() });

    expect(getStoredBrowserlessViewerSession('k')).toEqual(snapshot());

    jest.setSystemTime(Date.now() + MAX_AGE_MS + 1);

    expect(getStoredBrowserlessViewerSession('k')).toBeNull();
    expect(window.sessionStorage.getItem(`${STORAGE_PREFIX}k`)).toBeNull();
  });

  it('drops stored sessions whose cookies have expired', () => {
    storeSession('k', {
      ...snapshot({ cookieExpiresAt: new Date(Date.now() - 1000).toISOString() }),
      cachedAtMs: Date.now(),
    });

    expect(getStoredBrowserlessViewerSession('k')).toBeNull();
  });

  it('keeps sessions with unparseable cookie expiry', () => {
    storeSession('k', {
      ...snapshot({ cookieExpiresAt: 'not-a-date' }),
      cachedAtMs: Date.now(),
    });

    expect(getStoredBrowserlessViewerSession('k')).toEqual(
      snapshot({ cookieExpiresAt: 'not-a-date' }),
    );
  });

  it('removes corrupt payloads', () => {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}k`, '{not json');

    expect(getStoredBrowserlessViewerSession('k')).toBeNull();
    expect(window.sessionStorage.getItem(`${STORAGE_PREFIX}k`)).toBeNull();
  });

  it('consumes a stored session once', () => {
    storeSession('k', { ...snapshot(), cachedAtMs: Date.now() });

    expect(consumeStoredBrowserlessViewerSession('k')).toEqual(snapshot());
    expect(getStoredBrowserlessViewerSession('k')).toBeNull();
  });

  it('reuses a stored session instead of loading again', async () => {
    storeSession('k', { ...snapshot(), cachedAtMs: Date.now() });
    const load = jest.fn();

    await expect(startBrowserlessViewerPrewarm('k', load)).resolves.toEqual(snapshot());
    expect(load).not.toHaveBeenCalled();
  });

  it('loads once, stores the result and deduplicates pending work', async () => {
    let resolveLoad: (value: BrowserlessViewerSessionSnapshot) => void = () => undefined;
    const load = jest.fn(
      () =>
        new Promise<BrowserlessViewerSessionSnapshot>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const first = startBrowserlessViewerPrewarm('k', load);
    const second = startBrowserlessViewerPrewarm('k', load);

    expect(load).toHaveBeenCalledTimes(1);
    expect(getPendingBrowserlessViewerPrewarm('k')).not.toBeNull();

    resolveLoad(snapshot());

    await expect(first).resolves.toEqual(snapshot());
    await expect(second).resolves.toEqual(snapshot());
    expect(getPendingBrowserlessViewerPrewarm('k')).toBeNull();
    expect(getStoredBrowserlessViewerSession('k')).toEqual(snapshot());
  });

  it('resolves null on load failure and allows a retry', async () => {
    const failingLoad = jest.fn().mockRejectedValue(new Error('viewer down'));

    await expect(startBrowserlessViewerPrewarm('k', failingLoad)).resolves.toBeNull();
    expect(getPendingBrowserlessViewerPrewarm('k')).toBeNull();

    const retryLoad = jest.fn().mockResolvedValue(snapshot());
    await expect(startBrowserlessViewerPrewarm('k', retryLoad)).resolves.toEqual(snapshot());
    expect(retryLoad).toHaveBeenCalledTimes(1);
  });
});
