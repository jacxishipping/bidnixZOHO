const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || null;
const LOCAL_API_FALLBACK_PORT = '4000';
const TOKEN_STORAGE_KEYS = ['accessToken', 'token'] as const;
export const REFRESH_TOKEN_STORAGE_KEY = 'refreshToken';
export const SESSION_ID_STORAGE_KEY = 'sessionId';
export const AUTH_EXPIRED_EVENT = 'jxbidding:auth-expired';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

type RequestOptions = {
  method: HttpMethod;
  data?: unknown;
};

const TRANSIENT_RETRY_DELAYS_MS = [300, 900] as const;
const TRANSIENT_STATUS_CODES = new Set([500, 502, 503, 504]);
const TRANSIENT_OUTAGE_STATUS_CODES = new Set([502, 503, 504]);

export class ApiError extends Error {
  status: number;
  details: unknown;
  /** Field-level validation errors returned by NestJS */
  fieldErrors: Record<string, string[]>;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.fieldErrors = ApiError.extractFieldErrors(details);
  }

  private static extractFieldErrors(details: unknown): Record<string, string[]> {
    if (!details || typeof details !== 'object') return {};
    const payload = details as Record<string, unknown>;

    // NestJS class-validator returns { message: string[] } where each entry
    // may be "field constraint description". Group them by the first word
    // (which is typically the field name in class-validator messages).
    if (payload.fields && typeof payload.fields === 'object') {
      return payload.fields as Record<string, string[]>;
    }

    const message = payload.message;
    if (Array.isArray(message)) {
      const grouped: Record<string, string[]> = {};
      for (const msg of message) {
        if (typeof msg !== 'string') continue;
        const field = msg.split(' ')[0] ?? '_';
        if (!grouped[field]) grouped[field] = [];
        grouped[field].push(msg);
      }
      return grouped;
    }

    return {};
  }
}

export const getApiBaseUrl = (): string | null => {
  if (API_BASE_URL) {
    return API_BASE_URL.replace(/\/$/, '');
  }

  if (typeof window === 'undefined') {
    return null;
  }

  const { hostname, protocol } = window.location;

  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return `${protocol}//${hostname}:${LOCAL_API_FALLBACK_PORT}/api`;
  }

  return '/api';
};

const getAuthToken = (): string | null => {
  return null;
};

const notifyAuthExpired = () => {
  if (typeof window !== 'undefined') {
    for (const key of TOKEN_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    localStorage.removeItem(SESSION_ID_STORAGE_KEY);

    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }
};

const buildUrl = (url: string) => {
  const resolvedApiBaseUrl = getApiBaseUrl();

  if (!resolvedApiBaseUrl) {
    throw new Error('Missing NEXT_PUBLIC_API_URL environment variable.');
  }

  const normalizedPath = url.startsWith('/') ? url : `/${url}`;

  return `${resolvedApiBaseUrl}${normalizedPath}`;
};

const createRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const buildHeaders = (data?: unknown): HeadersInit => {
  const token = getAuthToken();

  return {
    Accept: 'application/json',
    'X-Request-Id': createRequestId(),
    ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs));

const isRetryableMethod = (method: HttpMethod) => method === 'GET';

const isTransientNetworkError = (error: unknown) => {
  if (!(error instanceof Error)) {
    return false;
  }

  return /failed to fetch|fetch failed|networkerror|load failed|econnreset|socket hang up/i.test(
    error.message,
  );
};

const getTransientBackendMessage = () =>
  'The backend is temporarily unavailable, likely because it is restarting. Please wait a moment and try again.';

const parseResponse = async (response: Response): Promise<unknown> => {
  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  const text = await response.text();
  return text || null;
};

const getErrorMessage = (payload: unknown, status: number): string => {
  if (typeof payload === 'string' && payload.trim()) {
    return payload;
  }

  if (typeof payload === 'object' && payload && 'message' in payload) {
    const message = (payload as { message?: unknown }).message;

    if (Array.isArray(message)) {
      return message.filter(Boolean).join(', ') || `Request failed with status ${status}`;
    }

    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }

  return `Request failed with status ${status}`;
};

let refreshPromise: Promise<boolean> | null = null;

const tryRefreshToken = async (): Promise<boolean> => {
  if (typeof window === 'undefined') return false;

  try {
    const res = await fetch(buildUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify({}),
    });

    if (!res.ok) return false;

    const body = (await res.json()) as {
      accessToken?: string;
      refreshToken?: string;
      session?: {
        id?: string;
      };
    };

    if (body.session?.id) {
      localStorage.setItem(SESSION_ID_STORAGE_KEY, body.session.id);
    }

    return true;
  } catch {
    return false;
  }
};

const executeRequest = async (url: string, method: HttpMethod, data?: unknown) => {
  const requestUrl = buildUrl(url);

  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(requestUrl, {
        method,
        headers: buildHeaders(data),
        credentials: 'include',
        ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
      });

      if (
        isRetryableMethod(method) &&
        TRANSIENT_STATUS_CODES.has(response.status) &&
        attempt < TRANSIENT_RETRY_DELAYS_MS.length
      ) {
        await wait(TRANSIENT_RETRY_DELAYS_MS[attempt]);
        continue;
      }

      return response;
    } catch (error) {
      if (
        isRetryableMethod(method) &&
        isTransientNetworkError(error) &&
        attempt < TRANSIENT_RETRY_DELAYS_MS.length
      ) {
        await wait(TRANSIENT_RETRY_DELAYS_MS[attempt]);
        continue;
      }

      if (isTransientNetworkError(error)) {
        throw new ApiError(getTransientBackendMessage(), 0, error);
      }

      throw error;
    }
  }
};

const request = async <T>(url: string, { method, data }: RequestOptions): Promise<T> => {
  const response = await executeRequest(url, method, data);

  const payload = await parseResponse(response);

  if (response.status === 401 && url !== '/auth/refresh' && url !== '/auth/login') {
    // Deduplicate concurrent refresh attempts.
    if (!refreshPromise) {
      refreshPromise = tryRefreshToken().finally(() => {
        refreshPromise = null;
      });
    }

    const refreshed = await refreshPromise;

    if (refreshed) {
      // Retry the original request with the new token.
      const retryResponse = await executeRequest(url, method, data);

      const retryPayload = await parseResponse(retryResponse);

      if (!retryResponse.ok) {
        if (retryResponse.status === 401) {
          notifyAuthExpired();
        }
        throw new ApiError(
          getErrorMessage(retryPayload, retryResponse.status),
          retryResponse.status,
          retryPayload,
        );
      }

      return retryPayload as T;
    }

    notifyAuthExpired();
  }

  if (!response.ok) {
    const message = TRANSIENT_OUTAGE_STATUS_CODES.has(response.status)
      ? getTransientBackendMessage()
      : getErrorMessage(payload, response.status);
    throw new ApiError(message, response.status, payload);
  }

  return payload as T;
};

export const get = <T>(url: string) => request<T>(url, { method: 'GET' });

export const post = <T, D = unknown>(url: string, data: D) =>
  request<T>(url, { method: 'POST', data });

export const patch = <T, D = unknown>(url: string, data: D) =>
  request<T>(url, { method: 'PATCH', data });

const deleteRequest = <T>(url: string) => request<T>(url, { method: 'DELETE' });

export { deleteRequest as delete };
