import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'jxbidding_access_token';
const REFRESH_TOKEN_KEY = 'jxbidding_refresh_token';

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

const isExpoTunnelHost = (value: string) => {
  const normalizedValue = value.trim().toLowerCase();

  return normalizedValue.endsWith('.exp.direct')
    || normalizedValue.endsWith('.exp.host')
    || normalizedValue.endsWith('.expo.dev');
};

const normalizeOrigin = (value: string | undefined | null) => {
  if (!value) {
    return null;
  }

  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return null;
  }

  try {
    const url = trimmedValue.includes('://') ? new URL(trimmedValue) : new URL(`http://${trimmedValue}`);
    return trimTrailingSlash(url.origin);
  } catch {
    return null;
  }
};

const normalizeApiBaseUrl = (value: string | undefined | null) => {
  const origin = normalizeOrigin(value);

  if (!origin) {
    return null;
  }

  return `${origin}/api`;
};

const resolveLocalWebApiBaseUrl = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }

  const hostname = window.location.hostname.trim().toLowerCase();

  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return `http://${hostname}:4000/api`;
  }

  return null;
};

const resolveCodespacesForwardedOrigin = (targetPort: number) => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return null;
  }

  const { hostname, protocol } = window.location;
  const match = hostname.match(/^(.*?)-(\d+)\.(app\.github\.dev)$/i);

  if (!match) {
    return null;
  }

  const [, prefix, , domain] = match;
  return `${protocol}//${prefix}-${targetPort}.${domain}`;
};

const ENV_API_BASE_URLS = [
  normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_URL),
].filter((value): value is string => Boolean(value));

export const WEB_BASE_URL =
  normalizeOrigin(process.env.EXPO_PUBLIC_WEB_URL) ?? 'http://localhost:3000';

const getHostFromUri = (value: string | undefined | null) => {
  if (!value) {
    return null;
  }

  try {
    if (value.includes('://')) {
      return new URL(value).hostname || null;
    }

    return value.split(':')[0] || null;
  } catch {
    return null;
  }
};

const getDefaultApiBaseUrl = () => {
  const envApiBaseUrl = ENV_API_BASE_URLS[0];

  if (envApiBaseUrl) {
    return envApiBaseUrl;
  }

  const localWebApiBaseUrl = resolveLocalWebApiBaseUrl();

  if (localWebApiBaseUrl) {
    return localWebApiBaseUrl;
  }

  if (Platform.OS === 'web') {
    return 'http://localhost:4000/api';
  }

  const host = getHostCandidates()[0];

  if (host) {
    return `http://${host}:4000/api`;
  }

  return 'http://localhost:4000/api';
};

const getHostCandidates = () => {
  const manifestHost = getHostFromUri((Constants as any).expoGoConfig?.debuggerHost);
  const manifest2Host = getHostFromUri((Constants as any).manifest2?.extra?.expoClient?.hostUri);
  const expoHost = getHostFromUri(Constants.expoConfig?.hostUri);
  const linkingHost = getHostFromUri(Constants.linkingUri);

  return [expoHost, manifestHost, manifest2Host, linkingHost].filter(
    (value): value is string => typeof value === 'string' && value.length > 0 && !isExpoTunnelHost(value),
  );
};

const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean)));

const getSocketBaseUrlCandidates = () => {
  const envSocketUrl = normalizeOrigin(process.env.EXPO_PUBLIC_SOCKET_URL);

  if (Platform.OS === 'web') {
    const forwardedWebApiBaseUrl = resolveCodespacesForwardedOrigin(4000);

    return unique([
      ...(envSocketUrl ? [envSocketUrl] : []),
      ...(forwardedWebApiBaseUrl ? [forwardedWebApiBaseUrl] : []),
      'http://localhost:4000',
      'http://127.0.0.1:4000',
    ]);
  }

  const hostUrls = getHostCandidates().map((host) => `http://${host}:4000`);
  const emulatorUrls = Platform.OS === 'android' ? ['http://10.0.2.2:4000'] : [];

  return unique([
    ...(envSocketUrl ? [envSocketUrl] : []),
    ...hostUrls,
    ...emulatorUrls,
    'http://127.0.0.1:4000',
    'http://localhost:4000',
  ]);
};

export const SOCKET_BASE_URL_CANDIDATES = getSocketBaseUrlCandidates();

const getApiBaseUrlCandidates = () => {
  if (Platform.OS === 'web') {
    const localWebApiBaseUrl = resolveLocalWebApiBaseUrl();
    const forwardedWebApiBaseUrl = resolveCodespacesForwardedOrigin(4000);

    if (localWebApiBaseUrl) {
      return unique([
        localWebApiBaseUrl,
        'http://localhost:4000/api',
        'http://127.0.0.1:4000/api',
        ...ENV_API_BASE_URLS,
      ]);
    }

    return unique([
      ...(forwardedWebApiBaseUrl ? [`${forwardedWebApiBaseUrl}/api`] : []),
      'http://localhost:4000/api',
      'http://127.0.0.1:4000/api',
      ...ENV_API_BASE_URLS,
    ]);
  }

  const hostUrls = getHostCandidates().map((host) => `http://${host}:4000/api`);
  const emulatorUrls = Platform.OS === 'android' ? ['http://10.0.2.2:4000/api'] : [];

  return unique([
    ...ENV_API_BASE_URLS,
    ...hostUrls,
    ...emulatorUrls,
    getDefaultApiBaseUrl(),
    'http://127.0.0.1:4000/api',
    'http://localhost:4000/api',
  ]);
};

export let API_BASE_URL = getApiBaseUrlCandidates()[0] ?? getDefaultApiBaseUrl();

// ─── Error class ────────────────────────────────────────────────────────────

export class ApiError extends Error {
  status: number;
  details: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// ─── Token Storage Abstraction ──────────────────────────────────────────────

const tokenStore = Platform.OS === 'web' ? {
  getItem: (key: string) => Promise.resolve(typeof window !== 'undefined' ? window.localStorage.getItem(key) : null),
  setItem: (key: string, value: string) => Promise.resolve(typeof window !== 'undefined' && window.localStorage.setItem(key, value)),
  deleteItem: (key: string) => Promise.resolve(typeof window !== 'undefined' && window.localStorage.removeItem(key)),
} : {
  getItem: SecureStore.getItemAsync,
  setItem: SecureStore.setItemAsync,
  deleteItem: SecureStore.deleteItemAsync,
};

// ─── Token helpers ───────────────────────────────────────────────────────────

const saveTokenWeb = async (token: string) => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_KEY, token);
  }
};

const clearTokenWeb = async () => {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(TOKEN_KEY);
  }
};

const getTokenWeb = async () => {
  if (typeof window !== 'undefined') {
    return window.localStorage.getItem(TOKEN_KEY);
  }

  return null;
};

export const saveToken = (token: string) => tokenStore.setItem(TOKEN_KEY, token);

export const clearToken = async () => {
  await tokenStore.deleteItem(TOKEN_KEY);
  await tokenStore.deleteItem(REFRESH_TOKEN_KEY);
};

export const getToken = () => tokenStore.getItem(TOKEN_KEY);

export const saveRefreshToken = (token: string) => tokenStore.setItem(REFRESH_TOKEN_KEY, token);

export const getRefreshToken = (): Promise<string | null> => tokenStore.getItem(REFRESH_TOKEN_KEY);

// ─── Type Guards ─────────────────────────────────────────────────────────────

interface RefreshResponse {
  accessToken?: string;
  refreshToken?: string;
}

const isRefreshResponse = (body: unknown): body is RefreshResponse =>
  typeof body === 'object' && body !== null && ('accessToken' in body || 'refreshToken' in body);

// ─── HTTP ────────────────────────────────────────────────────────────────────

const buildHeaders = async (hasBody: boolean): Promise<HeadersInit> => {
  const token = await getToken();
  return {
    Accept: 'application/json',
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const parseResponse = async (res: Response): Promise<unknown> => {
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) {
    try { return await res.json(); } catch { return null; }
  }
  return res.text();
};

const shouldTryNextBaseUrl = (res: Response) => {
  if (res.ok) {
    return false;
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();

  return (res.status === 404 || res.status === 502 || res.status === 503 || res.status === 504)
    && contentType.includes('text/html');
};

let refreshPromise: Promise<boolean> | null = null;

export const refreshSession = async (): Promise<boolean> => {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return false;

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) return false;

    const body = await res.json();

    if (isRefreshResponse(body)) {
      if (body.accessToken) await saveToken(body.accessToken);
      if (body.refreshToken) await saveRefreshToken(body.refreshToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

const doFetch = async (path: string, method: string, data?: unknown): Promise<{ res: Response; baseUrl: string }> => {
  const headers = await buildHeaders(data !== undefined);
  const baseUrls = unique([API_BASE_URL, ...getApiBaseUrlCandidates()]);
  let networkError: unknown = null;

  for (const baseUrl of baseUrls) {
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
      });

      if (shouldTryNextBaseUrl(res)) {
        continue;
      }

      API_BASE_URL = baseUrl;
      return { res, baseUrl };
    } catch (error) {
      networkError = error;
    }
  }

  const message = networkError instanceof Error ? networkError.message : 'Unknown network error';
  throw new ApiError(
    `Network error while reaching the backend. Tried ${baseUrls.join(', ')}. Confirm the backend is running and that the device can reach your development machine. For a physical phone, localhost will not work unless you expose the backend through a reachable host or replace it with your machine's LAN IP. (${message})`,
    0,
    networkError,
  );
};

const request = async <T>(path: string, method: string, data?: unknown): Promise<T> => {
  const { res } = await doFetch(path, method, data);

  if (res.status === 401 && path !== '/auth/refresh' && path !== '/auth/login') {
    if (!refreshPromise) {
      refreshPromise = refreshSession().finally(() => { refreshPromise = null; });
    }

    const refreshed = await refreshPromise;

    if (refreshed) {
      const retry = await doFetch(path, method, data);
      const retryBody = await parseResponse(retry.res);
      if (!retry.res.ok) {
        throw new ApiError((retryBody as { message?: string })?.message ?? `HTTP ${retry.res.status}`, retry.res.status, retryBody);
      }
      return retryBody as T;
    }
  }

  const body = await parseResponse(res);
  if (!res.ok) {
    const msg = (body as { message?: string })?.message ?? `HTTP ${res.status}`;
    throw new ApiError(msg, res.status, body);
  }
  return body as T;
};

export const get  = <T>(url: string)                    => request<T>(url, 'GET');
export const post = <T, P>(url: string, data: P)        => request<T>(url, 'POST', data);
export const patch= <T, P>(url: string, data: P)        => request<T>(url, 'PATCH', data);
export const del  = <T>(url: string)                    => request<T>(url, 'DELETE');
