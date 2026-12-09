import {
  ApiError,
  AUTH_EXPIRED_EVENT,
  REFRESH_TOKEN_STORAGE_KEY,
  SESSION_ID_STORAGE_KEY,
  delete as deleteRequest,
  get,
  getApiBaseUrl,
  patch,
  post,
} from './api';

type MockResponse = {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  json: jest.Mock;
  text: jest.Mock;
};

const mockResponse = (
  body: unknown,
  status = 200,
  contentType = 'application/json',
): MockResponse => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => contentType },
  json: jest.fn().mockResolvedValue(body),
  text: jest.fn().mockResolvedValue(typeof body === 'string' ? body : JSON.stringify(body)),
});

const fetchMock = jest.fn();

const asResponse = (response: MockResponse) => response as unknown as Response;

const lastRequest = () => {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1] as [
    string,
    RequestInit,
  ];
  return { url, init };
};

const TRANSIENT_MESSAGE =
  'The backend is temporarily unavailable, likely because it is restarting. Please wait a moment and try again.';

describe('getApiBaseUrl', () => {
  it('falls back to the local backend port for localhost', () => {
    expect(getApiBaseUrl()).toBe('http://localhost:4000/api');
  });

  it('strips a trailing slash from the configured API URL', () => {
    const previous = process.env.NEXT_PUBLIC_API_URL;
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/';
    jest.resetModules();

    let baseUrl: string | null = null;
    jest.isolateModules(() => {
      baseUrl = jest.requireActual<{ getApiBaseUrl: () => string | null }>('./api').getApiBaseUrl();
    });

    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = previous;
    }

    expect(baseUrl).toBe('https://api.example.com');
  });
});

describe('request', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
    localStorage.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends a GET with a request id and credentials', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse({ items: [1] })));

    await expect(get<{ items: number[] }>('/dealers')).resolves.toEqual({ items: [1] });

    const { url, init } = lastRequest();
    expect(url).toBe('http://localhost:4000/api/dealers');
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('include');
    expect(init.headers).toMatchObject({ Accept: 'application/json' });
    expect((init.headers as Record<string, string>)['X-Request-Id']).toEqual(expect.any(String));
    expect(init.body).toBeUndefined();
  });

  it('normalizes paths without a leading slash', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse({})));

    await get('dealers');

    expect(lastRequest().url).toBe('http://localhost:4000/api/dealers');
  });

  it('sends JSON bodies for POST and PATCH', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse({ id: 1 }, 201)));

    await post('/dealers', { name: 'Acme' });
    let request = lastRequest();
    expect(request.init.method).toBe('POST');
    expect(request.init.body).toBe(JSON.stringify({ name: 'Acme' }));
    expect((request.init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/json',
    );

    await patch('/dealers/1', { name: 'Acme 2' });
    request = lastRequest();
    expect(request.init.method).toBe('PATCH');
    expect(request.init.body).toBe(JSON.stringify({ name: 'Acme 2' }));
  });

  it('sends a DELETE without a body', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse(null, 204)));

    await expect(deleteRequest('/dealers/1')).resolves.toBeNull();

    const { init } = lastRequest();
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('returns text payloads and null for empty ones', async () => {
    fetchMock.mockResolvedValueOnce(asResponse(mockResponse('plain text', 200, 'text/plain')));
    await expect(get<string>('/health')).resolves.toBe('plain text');

    fetchMock.mockResolvedValueOnce(asResponse(mockResponse('', 200, 'text/plain')));
    await expect(get<string | null>('/health')).resolves.toBeNull();
  });

  it('treats invalid JSON as an empty payload', async () => {
    const response = mockResponse({});
    response.json.mockRejectedValue(new SyntaxError('bad json'));
    fetchMock.mockResolvedValue(asResponse(response));

    await expect(get('/dealers')).resolves.toBeNull();
  });

  it('maps NestJS validation messages to field errors', async () => {
    fetchMock.mockResolvedValue(
      asResponse(
        mockResponse(
          {
            message: [
              'name must be a string',
              'name should not be empty',
              'email must be an email',
            ],
          },
          400,
        ),
      ),
    );

    const error = await post('/dealers', {}).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: 'name must be a string, name should not be empty, email must be an email',
      fieldErrors: {
        name: ['name must be a string', 'name should not be empty'],
        email: ['email must be an email'],
      },
    });
  });

  it('prefers explicit field errors from the payload', async () => {
    fetchMock.mockResolvedValue(
      asResponse(mockResponse({ fields: { email: ['email is taken'] } }, 409)),
    );

    const error = await post('/dealers', {}).catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      status: 409,
      message: 'Request failed with status 409',
      fieldErrors: { email: ['email is taken'] },
    });
  });

  it('uses string error payloads as the message', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse('Forbidden', 403, 'text/plain')));

    await expect(get('/dealers')).rejects.toMatchObject({ status: 403, message: 'Forbidden' });
  });

  it('retries GET requests on transient status codes', async () => {
    jest.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(asResponse(mockResponse({}, 503)))
      .mockResolvedValueOnce(asResponse(mockResponse({ ok: true })));

    const promise = get('/dealers');
    await jest.advanceTimersByTimeAsync(300);

    await expect(promise).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry mutations on transient status codes', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse({}, 503)));

    await expect(post('/dealers', {})).rejects.toMatchObject({
      status: 503,
      message: TRANSIENT_MESSAGE,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries GET network failures and reports them as an outage', async () => {
    jest.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const promise = get('/dealers');
    const assertion = expect(promise).rejects.toMatchObject({
      status: 0,
      message: TRANSIENT_MESSAGE,
    });

    await jest.advanceTimersByTimeAsync(300);
    await jest.advanceTimersByTimeAsync(900);

    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('refreshes the session once on 401 and retries the request', async () => {
    fetchMock
      .mockResolvedValueOnce(asResponse(mockResponse({}, 401)))
      .mockResolvedValueOnce(asResponse(mockResponse({ session: { id: 'session-1' } })))
      .mockResolvedValueOnce(asResponse(mockResponse({ ok: true })));

    await expect(get('/dealers')).resolves.toEqual({ ok: true });

    const refreshCall = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(refreshCall[0]).toBe('http://localhost:4000/api/auth/refresh');
    expect(refreshCall[1]).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(localStorage.getItem(SESSION_ID_STORAGE_KEY)).toBe('session-1');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears stored tokens and notifies when the refresh fails', async () => {
    const listener = jest.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);
    localStorage.setItem('accessToken', 'access');
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'refresh');
    localStorage.setItem(SESSION_ID_STORAGE_KEY, 'session');
    fetchMock
      .mockResolvedValueOnce(asResponse(mockResponse({}, 401)))
      .mockResolvedValueOnce(asResponse(mockResponse({}, 401)));

    await expect(get('/dealers')).rejects.toMatchObject({ status: 401 });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(SESSION_ID_STORAGE_KEY)).toBeNull();

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
  });

  it('does not refresh for the refresh endpoint itself', async () => {
    fetchMock.mockResolvedValue(asResponse(mockResponse({}, 401)));

    await expect(post('/auth/refresh', {})).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('deduplicates concurrent refresh attempts', async () => {
    let releaseRefresh: (value: MockResponse) => void = () => undefined;
    const refreshGate = new Promise<MockResponse>((resolve) => {
      releaseRefresh = resolve;
    });
    const attempts: Record<string, number> = {};

    fetchMock.mockImplementation((url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return refreshGate;
      }

      attempts[url] = (attempts[url] ?? 0) + 1;
      return Promise.resolve(
        asResponse(attempts[url] === 1 ? mockResponse({}, 401) : mockResponse({ ok: true })),
      );
    });

    const first = get('/dealers');
    const second = get('/vehicles');
    await Promise.resolve();

    releaseRefresh(mockResponse({ session: { id: 'session-2' } }));

    await expect(Promise.all([first, second])).resolves.toEqual([{ ok: true }, { ok: true }]);

    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/refresh'),
    );
    expect(refreshCalls).toHaveLength(1);
  });
});
