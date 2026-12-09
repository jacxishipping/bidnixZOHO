import { ApiError, get, post } from '@/lib/api';

import { ACCESS_TOKEN_STORAGE_KEY, hasLocalSessionHint, useAuthStore } from './auth-store';

jest.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;

    constructor(message: string, status = 500) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }

  return {
    ApiError,
    get: jest.fn(),
    post: jest.fn(),
    REFRESH_TOKEN_STORAGE_KEY: 'refreshToken',
    SESSION_ID_STORAGE_KEY: 'sessionId',
  };
});

const mockedGet = get as jest.Mock;
const mockedPost = post as jest.Mock;

const user = {
  id: 'user-1',
  name: 'Dealer',
  email: 'dealer@example.com',
  role: 'dealer' as const,
  emailVerifiedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  impersonatedBy: null,
  supportReason: null,
};

describe('auth-store', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    useAuthStore.setState({
      user: null,
      token: null,
      hydrated: false,
      sessionChecked: false,
    });
  });

  describe('hasLocalSessionHint', () => {
    it('reports whether a session id is stored', () => {
      expect(hasLocalSessionHint()).toBe(false);

      localStorage.setItem('sessionId', 'session-1');
      expect(hasLocalSessionHint()).toBe(true);
    });

    it('treats storage failures as no hint', () => {
      jest.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
        throw new Error('blocked');
      });

      expect(hasLocalSessionHint()).toBe(false);
    });
  });

  describe('login', () => {
    it('stores the session id, clears legacy tokens and sets the user', async () => {
      localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, 'legacy-access');
      localStorage.setItem('token', 'legacy-token');
      localStorage.setItem('refreshToken', 'legacy-refresh');
      mockedPost.mockResolvedValueOnce({ user, session: { id: 'session-1' } });

      await useAuthStore.getState().login({ email: 'dealer@example.com', password: 'pw' });

      expect(mockedPost).toHaveBeenCalledWith('/auth/login', {
        email: 'dealer@example.com',
        password: 'pw',
      });
      expect(localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(localStorage.getItem('sessionId')).toBe('session-1');

      const state = useAuthStore.getState();
      expect(state.user).toEqual(user);
      expect(state.token).toBe('cookie-session');
      expect(state.hydrated).toBe(true);
      expect(state.sessionChecked).toBe(true);
    });
  });

  describe('logout', () => {
    it('clears the session and redirects to login', async () => {
      localStorage.setItem('sessionId', 'session-1');
      useAuthStore.setState({ user, token: 'cookie-session' });
      mockedPost.mockResolvedValueOnce(null);

      await useAuthStore.getState().logout();

      expect(mockedPost).toHaveBeenCalledWith('/auth/logout', {});
      expect(localStorage.getItem('sessionId')).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().token).toBeNull();
    });

    it('still signs out locally when the logout request fails', async () => {
      localStorage.setItem('sessionId', 'session-1');
      mockedPost.mockRejectedValueOnce(new ApiError('Network down', 0));

      await useAuthStore.getState().logout();

      expect(localStorage.getItem('sessionId')).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
    });
  });

  describe('restoreSession', () => {
    it('restores the user from the session cookie', async () => {
      mockedGet.mockResolvedValueOnce(user);

      await useAuthStore.getState().restoreSession();

      expect(mockedGet).toHaveBeenCalledWith('/auth/me');
      expect(useAuthStore.getState().user).toEqual(user);
      expect(useAuthStore.getState().token).toBe('cookie-session');
      expect(useAuthStore.getState().sessionChecked).toBe(true);
    });

    it('clears stale session state on 401 without logging', async () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      localStorage.setItem('sessionId', 'expired');
      mockedGet.mockRejectedValueOnce(new ApiError('Unauthorized', 401));

      await useAuthStore.getState().restoreSession();

      expect(localStorage.getItem('sessionId')).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().hydrated).toBe(true);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('logs unexpected restore failures', async () => {
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      mockedGet.mockRejectedValueOnce(new ApiError('Server exploded', 500));

      await useAuthStore.getState().restoreSession();

      expect(consoleError).toHaveBeenCalledWith('Failed to restore session.', expect.any(ApiError));
    });
  });

  it('marks the store hydrated when skipping public session restore', () => {
    useAuthStore.getState().skipPublicSessionRestore();

    expect(useAuthStore.getState().hydrated).toBe(true);
  });
});
