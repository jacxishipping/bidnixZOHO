const mockSecureStore = {
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
};

const mockPlatform = { OS: 'ios' as string };

jest.mock('expo-secure-store', () => mockSecureStore, { virtual: true });
jest.mock('react-native', () => ({ Platform: mockPlatform }), { virtual: true });

type ApiModule = typeof import('./api');

const loadApi = (): ApiModule => {
  let api!: ApiModule;
  jest.isolateModules(() => {
    api = require('./api') as ApiModule;
  });
  return api;
};

const fetchMock = jest.fn();

const jsonResponse = (
  body: unknown,
  {
    status = 200,
    contentType = 'application/json',
  }: { status?: number; contentType?: string } = {},
) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null),
    },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  }) as unknown as Response;

const installWindow = (hostname = 'localhost', protocol = 'http:') => {
  const storage = new Map<string, string>();
  const windowStub = {
    location: { hostname, protocol },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    },
  };
  (globalThis as unknown as { window: unknown }).window = windowStub;
  return storage;
};

beforeEach(() => {
  jest.resetAllMocks();
  mockPlatform.OS = 'ios';
  delete process.env.EXPO_PUBLIC_API_URL;
  delete process.env.EXPO_PUBLIC_SOCKET_URL;
  delete process.env.EXPO_PUBLIC_WEB_URL;
  delete (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { fetch: jest.Mock }).fetch = fetchMock;
});

describe('base URL resolution', () => {
  it('derives production origins by default', () => {
    const api = loadApi();

    expect(api.API_BASE_URL).toBe('https://bidnix.io/api');
    expect(api.SOCKET_BASE_URL_CANDIDATES).toEqual(['https://bidnix.io']);
    expect(api.WEB_BASE_URL).toBe('https://bidnix.io');
  });

  it('normalizes env overrides, adding a scheme and stripping trailing slashes', () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://192.168.1.5:4000/';
    process.env.EXPO_PUBLIC_SOCKET_URL = '192.168.1.5:4000';
    process.env.EXPO_PUBLIC_WEB_URL = 'https://staging.example.com/';

    const api = loadApi();

    expect(api.API_BASE_URL).toBe('http://192.168.1.5:4000/api');
    expect(api.SOCKET_BASE_URL_CANDIDATES).toEqual([
      'http://192.168.1.5:4000',
      'https://bidnix.io',
    ]);
    expect(api.WEB_BASE_URL).toBe('https://staging.example.com');
  });

  it('ignores blank or unparsable env values', () => {
    process.env.EXPO_PUBLIC_API_URL = '   ';
    process.env.EXPO_PUBLIC_SOCKET_URL = 'http://';
    process.env.EXPO_PUBLIC_WEB_URL = 'not a url';

    const api = loadApi();

    expect(api.API_BASE_URL).toBe('https://bidnix.io/api');
    expect(api.SOCKET_BASE_URL_CANDIDATES).toEqual(['https://bidnix.io']);
    expect(api.WEB_BASE_URL).toBe('https://bidnix.io');
  });

  it('prefers the codespaces forwarded origin on web', () => {
    mockPlatform.OS = 'web';
    installWindow('codespace-3000.app.github.dev', 'https:');

    const api = loadApi();

    expect(api.API_BASE_URL).toBe('https://codespace-4000.app.github.dev/api');
    expect(api.SOCKET_BASE_URL_CANDIDATES).toEqual([
      'https://bidnix.io',
      'https://codespace-4000.app.github.dev',
    ]);
  });
});

describe('token storage', () => {
  it('uses SecureStore on native', async () => {
    mockSecureStore.getItemAsync.mockResolvedValue('token-1');
    const api = loadApi();

    await expect(api.getToken()).resolves.toBe('token-1');
    expect(mockSecureStore.getItemAsync).toHaveBeenCalledWith('jxbidding_access_token');

    await api.saveToken('abc');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith('jxbidding_access_token', 'abc');

    await api.saveRefreshToken('refresh');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith('jxbidding_refresh_token', 'refresh');

    await api.clearToken();
    expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith('jxbidding_access_token');
    expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith('jxbidding_refresh_token');
  });

  it('uses localStorage on web', async () => {
    mockPlatform.OS = 'web';
    const storage = installWindow();
    const api = loadApi();

    await api.saveToken('web-token');

    expect(storage.get('jxbidding_access_token')).toBe('web-token');
    await expect(api.getToken()).resolves.toBe('web-token');

    await api.clearToken();

    expect(storage.has('jxbidding_access_token')).toBe(false);
  });
});

describe('ApiError', () => {
  it('carries the status and details', () => {
    const api = loadApi();
    const error = new api.ApiError('boom', 500, { detail: 1 });

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ApiError');
    expect(error.message).toBe('boom');
    expect(error.status).toBe(500);
    expect(error.details).toEqual({ detail: 1 });
  });
});

describe('http helpers', () => {
  it('sends the bearer token and returns parsed JSON', async () => {
    mockSecureStore.getItemAsync.mockResolvedValue('token-1');
    fetchMock.mockResolvedValue(jsonResponse({ id: 1 }));
    const api = loadApi();

    await expect(api.get<{ id: number }>('/vehicles')).resolves.toEqual({ id: 1 });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    expect(url).toBe('https://bidnix.io/api/vehicles');
    expect(init.method).toBe('GET');
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer token-1',
    });
    expect(init).not.toHaveProperty('body');
  });

  it('serializes bodies for post and patch and omits them for delete', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ok: true }, { status: 201 }));
    const api = loadApi();

    await api.post('/items', { a: 1 });
    await api.patch('/items/1', { a: 2 });
    await api.del('/items/1');

    const [, postInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [, patchInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    const [, deleteInit] = fetchMock.mock.calls[2] as [string, RequestInit];

    expect(postInit).toMatchObject({
      method: 'POST',
      body: JSON.stringify({ a: 1 }),
      headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
    });
    expect(patchInit).toMatchObject({ method: 'PATCH', body: JSON.stringify({ a: 2 }) });
    expect(deleteInit.method).toBe('DELETE');
    expect(deleteInit).not.toHaveProperty('body');
  });

  it('returns null for 204 responses and plain text for non-JSON responses', async () => {
    const api = loadApi();

    fetchMock.mockResolvedValueOnce(jsonResponse(null, { status: 204, contentType: '' }));
    await expect(api.get('/empty')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(jsonResponse('plain', { contentType: 'text/plain' }));
    await expect(api.get('/text')).resolves.toBe('plain');
  });

  it('returns null when a JSON response cannot be parsed', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => {
        throw new Error('bad json');
      },
    } as unknown as Response);
    const api = loadApi();

    await expect(api.get('/broken')).resolves.toBeNull();
  });

  it('throws ApiError with the server message, falling back to the status', async () => {
    const api = loadApi();

    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Nope' }, { status: 400 }));
    await expect(api.get('/bad')).rejects.toMatchObject({
      name: 'ApiError',
      message: 'Nope',
      status: 400,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({}, { status: 500 }));
    await expect(api.get('/worse')).rejects.toMatchObject({
      message: 'HTTP 500',
      status: 500,
    });
  });
});

describe('base URL fallback', () => {
  it('falls over to the next candidate when a host answers with an HTML error page', async () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://10.0.0.2:4000';
    fetchMock
      .mockResolvedValueOnce(jsonResponse('<html>', { status: 404, contentType: 'text/html' }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const api = loadApi();

    await expect(api.get('/ping')).resolves.toEqual({ ok: true });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://10.0.0.2:4000/api/ping',
      'https://bidnix.io/api/ping',
    ]);
    expect(api.API_BASE_URL).toBe('https://bidnix.io/api');
  });

  it('throws a network ApiError when every host answers with an HTML error page', async () => {
    fetchMock.mockResolvedValue(jsonResponse('<html>', { status: 404, contentType: 'text/html' }));
    const api = loadApi();

    await expect(api.get('/ping')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      message: expect.stringContaining('https://bidnix.io/api'),
    });
  });

  it('throws a network ApiError carrying the original error', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    const api = loadApi();

    await expect(api.get('/ping')).rejects.toMatchObject({
      status: 0,
      message: expect.stringContaining('offline'),
    });
  });
});

describe('session refresh', () => {
  const storeTokens = (access: string | null, refresh: string | null) => {
    mockSecureStore.getItemAsync.mockImplementation(async (key: string) => {
      if (key === 'jxbidding_access_token') return access;
      if (key === 'jxbidding_refresh_token') return refresh;
      return null;
    });
  };

  it('returns false without a refresh token', async () => {
    storeTokens('expired', null);
    const api = loadApi();

    await expect(api.refreshSession()).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns false when the refresh call fails or returns no tokens', async () => {
    storeTokens('expired', 'refresh-1');
    const api = loadApi();

    fetchMock.mockResolvedValueOnce(jsonResponse({}, { status: 401 }));
    await expect(api.refreshSession()).resolves.toBe(false);

    fetchMock.mockResolvedValueOnce(jsonResponse({ user: 'me' }));
    await expect(api.refreshSession()).resolves.toBe(false);
  });

  it('returns false when the refresh call throws', async () => {
    storeTokens('expired', 'refresh-1');
    fetchMock.mockRejectedValue(new Error('offline'));
    const api = loadApi();

    await expect(api.refreshSession()).resolves.toBe(false);
  });

  it('stores the rotated tokens on success', async () => {
    storeTokens('expired', 'refresh-1');
    fetchMock.mockResolvedValue(
      jsonResponse({ accessToken: 'new-access', refreshToken: 'new-refresh' }),
    );
    const api = loadApi();

    await expect(api.refreshSession()).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://bidnix.io/api/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refreshToken: 'refresh-1' }),
      }),
    );
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(
      'jxbidding_access_token',
      'new-access',
    );
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(
      'jxbidding_refresh_token',
      'new-refresh',
    );
  });

  it('retries a 401 once after refreshing', async () => {
    storeTokens('expired', 'refresh-1');
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ message: 'Unauthorized' }, { status: 401 }))
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'new-access' }))
      .mockResolvedValueOnce(jsonResponse({ data: 'secret' }));
    const api = loadApi();

    await expect(api.get('/me')).resolves.toEqual({ data: 'secret' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://bidnix.io/api/me');
    expect(fetchMock.mock.calls[1][0]).toBe('https://bidnix.io/api/auth/refresh');
    expect(fetchMock.mock.calls[2][0]).toBe('https://bidnix.io/api/me');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(
      'jxbidding_access_token',
      'new-access',
    );
  });

  it('surfaces the original 401 when no refresh token is available', async () => {
    storeTokens(null, null);
    fetchMock.mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, { status: 401 }));
    const api = loadApi();

    await expect(api.get('/me')).rejects.toMatchObject({
      status: 401,
      message: 'Unauthorized',
    });
  });

  it('does not try to refresh the refresh or login endpoints', async () => {
    storeTokens('expired', 'refresh-1');
    fetchMock.mockResolvedValue(jsonResponse({ message: 'Bad credentials' }, { status: 401 }));
    const api = loadApi();

    await expect(api.post('/auth/login', { email: 'a@b.c' })).rejects.toMatchObject({
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
