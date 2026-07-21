const BROWSERLESS_PREWARM_STORAGE_PREFIX = 'browserless-viewer-prewarm';
const BROWSERLESS_PREWARM_MAX_AGE_MS = 2 * 60 * 1000;

export type BrowserlessViewerSessionSnapshot = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  viewerSessionId: string;
  viewerDevtoolsPath: string;
  viewerWebSocketPath: string;
  viewerFramePath: string;
  viewerInteractionPath: string;
  viewerStatusPath: string;
  viewerDebuggerVersion: string;
};

type StoredBrowserlessViewerSessionSnapshot = BrowserlessViewerSessionSnapshot & {
  cachedAtMs: number;
};

type BrowserlessPendingMap = Map<string, Promise<BrowserlessViewerSessionSnapshot | null>>;

declare global {
  interface Window {
    __browserlessViewerPrewarmPending?: BrowserlessPendingMap;
  }
}

const normalizePrewarmPart = (value: string | null | undefined) => (value ?? '').trim();

const getPendingPrewarmMap = (): BrowserlessPendingMap | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!window.__browserlessViewerPrewarmPending) {
    window.__browserlessViewerPrewarmPending = new Map<
      string,
      Promise<BrowserlessViewerSessionSnapshot | null>
    >();
  }

  return window.__browserlessViewerPrewarmPending;
};

const getStorageKey = (cacheKey: string) => `${BROWSERLESS_PREWARM_STORAGE_PREFIX}:${cacheKey}`;

const isExpired = (session: StoredBrowserlessViewerSessionSnapshot) => {
  if (Date.now() - session.cachedAtMs > BROWSERLESS_PREWARM_MAX_AGE_MS) {
    return true;
  }

  if (!session.cookieExpiresAt) {
    return false;
  }

  const expiresAtMs = new Date(session.cookieExpiresAt).getTime();

  return Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now();
};

export const buildBrowserlessViewerPrewarmKey = (
  accountId: string,
  targetUrl: string,
  lotNumber?: string | null,
) =>
  [
    normalizePrewarmPart(accountId),
    normalizePrewarmPart(targetUrl),
    normalizePrewarmPart(lotNumber),
  ].join('::');

export const getStoredBrowserlessViewerSession = (
  cacheKey: string,
): BrowserlessViewerSessionSnapshot | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  const rawValue = window.sessionStorage.getItem(getStorageKey(cacheKey));

  if (!rawValue) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawValue) as StoredBrowserlessViewerSessionSnapshot;

    if (isExpired(parsed)) {
      window.sessionStorage.removeItem(getStorageKey(cacheKey));
      return null;
    }

    const { cachedAtMs: _cachedAtMs, ...session } = parsed;
    return session;
  } catch {
    window.sessionStorage.removeItem(getStorageKey(cacheKey));
    return null;
  }
};

export const consumeStoredBrowserlessViewerSession = (
  cacheKey: string,
): BrowserlessViewerSessionSnapshot | null => {
  const session = getStoredBrowserlessViewerSession(cacheKey);

  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(getStorageKey(cacheKey));
  }

  return session;
};

export const getPendingBrowserlessViewerPrewarm = (cacheKey: string) =>
  getPendingPrewarmMap()?.get(cacheKey) ?? null;

export const startBrowserlessViewerPrewarm = (
  cacheKey: string,
  load: () => Promise<BrowserlessViewerSessionSnapshot>,
) => {
  const cachedSession = getStoredBrowserlessViewerSession(cacheKey);

  if (cachedSession) {
    return Promise.resolve(cachedSession);
  }

  const pendingMap = getPendingPrewarmMap();
  const existingPromise = pendingMap?.get(cacheKey);

  if (existingPromise) {
    return existingPromise;
  }

  const promise = load()
    .then((session) => {
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(
          getStorageKey(cacheKey),
          JSON.stringify({
            ...session,
            cachedAtMs: Date.now(),
          } satisfies StoredBrowserlessViewerSessionSnapshot),
        );
      }

      return session;
    })
    .catch(() => null)
    .finally(() => {
      pendingMap?.delete(cacheKey);
    });

  pendingMap?.set(cacheKey, promise);
  return promise;
};
