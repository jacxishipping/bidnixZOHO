const mockSecureStore = {
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
};

const mockPlatform = { OS: 'ios' as string };

const mockApi = {
  get: jest.fn(),
  post: jest.fn(),
  saveToken: jest.fn(),
  clearToken: jest.fn(),
  getToken: jest.fn(),
  saveRefreshToken: jest.fn(),
  getRefreshToken: jest.fn(),
  refreshSession: jest.fn(),
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message);
      this.name = 'ApiError';
    }
  },
};

jest.mock('expo-secure-store', () => mockSecureStore, { virtual: true });
jest.mock('react-native', () => ({ Platform: mockPlatform }), { virtual: true });
jest.mock('../lib/api', () => mockApi, { virtual: true });

type AuthStoreModule = typeof import('./auth-store');

const loadAuthStore = (): AuthStoreModule => {
  let mod!: AuthStoreModule;
  jest.isolateModules(() => {
    mod = require('./auth-store') as AuthStoreModule;
  });
  return mod;
};

const USER_KEY = 'jxbidding_auth_user';

const storedUser = (value: unknown) =>
  mockSecureStore.getItemAsync.mockResolvedValueOnce(
    typeof value === 'string' ? value : JSON.stringify(value),
  );

const validUser = { id: 'u1', name: 'Ada', email: 'ada@example.com', role: 'broker' } as const;

beforeEach(() => {
  jest.resetAllMocks();
  mockPlatform.OS = 'ios';
  mockApi.getToken.mockResolvedValue(null);
  mockApi.getRefreshToken.mockResolvedValue(null);
  mockSecureStore.getItemAsync.mockResolvedValue(null);
});

describe('auth-store login', () => {
  it('stores the token, refresh token and user on success', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockResolvedValue({
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
      user: validUser,
    });

    const user = await useAuthStore.getState().login({ email: 'ada@example.com', password: 'x' });

    expect(mockApi.post).toHaveBeenCalledWith('/auth/login', {
      email: 'ada@example.com',
      password: 'x',
    });
    expect(mockApi.saveToken).toHaveBeenCalledWith('tok-1');
    expect(mockApi.saveRefreshToken).toHaveBeenCalledWith('ref-1');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(USER_KEY, JSON.stringify(validUser));
    expect(user).toEqual(validUser);
    expect(useAuthStore.getState()).toMatchObject({
      user: validUser,
      token: 'tok-1',
      hydrated: true,
    });
  });

  it('accepts the snake_case access_token field', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockResolvedValue({ access_token: 'tok-2', user: validUser });

    await useAuthStore.getState().login({ brokerCode: 'ABC' });

    expect(mockApi.saveToken).toHaveBeenCalledWith('tok-2');
    expect(mockApi.saveRefreshToken).not.toHaveBeenCalled();
  });

  it('rejects a response without a token', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockResolvedValue({ user: validUser });

    await expect(useAuthStore.getState().login({ brokerCode: 'ABC' })).rejects.toMatchObject({
      message: 'Login response missing token',
      status: 500,
    });
    expect(mockApi.saveToken).not.toHaveBeenCalled();
  });

  it('rejects roles that are not allowed on mobile', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockResolvedValue({
      accessToken: 'tok-3',
      user: { ...validUser, role: 'viewer' },
    });

    await expect(useAuthStore.getState().login({ brokerCode: 'ABC' })).rejects.toMatchObject({
      message: 'This account is not eligible for mobile access',
      status: 403,
    });
    expect(mockApi.saveToken).not.toHaveBeenCalled();
  });
});

describe('auth-store logout', () => {
  it('revokes the refresh token, clears storage and resets state', async () => {
    const { useAuthStore } = loadAuthStore();
    useAuthStore.setState({ user: validUser, token: 'tok-1', hydrated: true });
    mockApi.getRefreshToken.mockResolvedValue('ref-1');
    mockApi.post.mockResolvedValue({});

    await useAuthStore.getState().logout();

    expect(mockApi.post).toHaveBeenCalledWith('/auth/logout', { refreshToken: 'ref-1' });
    expect(mockApi.clearToken).toHaveBeenCalled();
    expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith(USER_KEY);
    expect(useAuthStore.getState()).toMatchObject({ user: null, token: null });
  });

  it('skips the revoke call without a refresh token', async () => {
    const { useAuthStore } = loadAuthStore();

    await useAuthStore.getState().logout();

    expect(mockApi.post).not.toHaveBeenCalled();
    expect(mockApi.clearToken).toHaveBeenCalled();
  });

  it('still clears the session when revoking fails', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getRefreshToken.mockResolvedValue('ref-1');
    mockApi.post.mockRejectedValue(new Error('offline'));

    await useAuthStore.getState().logout();

    expect(mockApi.clearToken).toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe('auth-store restoreSession', () => {
  it('hydrates the user from /auth/me', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getToken.mockResolvedValue('tok-1');
    mockApi.get.mockResolvedValue(validUser);

    await useAuthStore.getState().restoreSession();

    expect(mockApi.get).toHaveBeenCalledWith('/auth/me');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(USER_KEY, JSON.stringify(validUser));
    expect(useAuthStore.getState()).toMatchObject({
      user: validUser,
      token: 'tok-1',
      hydrated: true,
    });
  });

  it('refreshes an expired access token before fetching the user', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getRefreshToken.mockResolvedValue('ref-1');
    mockApi.refreshSession.mockResolvedValue(true);
    mockApi.getToken.mockResolvedValueOnce(null).mockResolvedValueOnce('tok-new');
    mockApi.get.mockResolvedValue(validUser);

    await useAuthStore.getState().restoreSession();

    expect(mockApi.refreshSession).toHaveBeenCalled();
    expect(useAuthStore.getState().token).toBe('tok-new');
  });

  it('clears the session when no token can be obtained', async () => {
    const { useAuthStore } = loadAuthStore();

    await useAuthStore.getState().restoreSession();

    expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith(USER_KEY);
    expect(useAuthStore.getState()).toMatchObject({ user: null, token: null, hydrated: true });
  });

  it('clears the session when the cached user is ineligible', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getToken.mockResolvedValue('tok-1');
    mockApi.get.mockResolvedValue({ ...validUser, role: 'viewer' });

    await useAuthStore.getState().restoreSession();

    expect(mockApi.clearToken).toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({ user: null, token: null, hydrated: true });
  });

  it('clears the session on 401 from /auth/me', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getToken.mockResolvedValue('tok-1');
    mockApi.get.mockRejectedValue(new mockApi.ApiError('unauthorized', 401));

    await useAuthStore.getState().restoreSession();

    expect(mockApi.clearToken).toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({ user: null, hydrated: true });
  });

  it('keeps the cached user when the backend is unreachable', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getToken.mockResolvedValue('tok-1');
    storedUser(validUser);
    mockApi.get.mockRejectedValue(new Error('ECONNREFUSED'));

    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState()).toMatchObject({
      user: validUser,
      token: 'tok-1',
      hydrated: true,
    });
    expect(mockApi.clearToken).not.toHaveBeenCalled();
  });

  it('drops a cached user that fails validation', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.getToken.mockResolvedValue('tok-1');
    storedUser({ ...validUser, role: 'viewer' });
    mockApi.get.mockRejectedValue(new Error('ECONNREFUSED'));

    await useAuthStore.getState().restoreSession();

    expect(useAuthStore.getState()).toMatchObject({ user: null, hydrated: true });
  });
});

describe('auth-store helpers', () => {
  it('persists and clears the user through setUser', async () => {
    const { useAuthStore } = loadAuthStore();

    useAuthStore.getState().setUser(validUser);
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith(USER_KEY, JSON.stringify(validUser));
    expect(useAuthStore.getState().user).toEqual(validUser);

    useAuthStore.getState().setUser(null);
    expect(mockSecureStore.deleteItemAsync).toHaveBeenCalledWith(USER_KEY);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('returns whether a logout code is valid', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockResolvedValueOnce({ valid: true }).mockResolvedValueOnce({ valid: false });

    await expect(useAuthStore.getState().verifyLogoutCode('1234')).resolves.toBe(true);
    await expect(useAuthStore.getState().verifyLogoutCode('0000')).resolves.toBe(false);
    expect(mockApi.post).toHaveBeenCalledWith('/auth/verify-logout-code', { code: '1234' });
  });

  it('treats a failed verification as invalid', async () => {
    const { useAuthStore } = loadAuthStore();
    mockApi.post.mockRejectedValue(new Error('boom'));

    await expect(useAuthStore.getState().verifyLogoutCode('1234')).resolves.toBe(false);
  });
});
