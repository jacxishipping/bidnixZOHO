import { create } from 'zustand';
import { get, post, saveToken, clearToken, getToken, saveRefreshToken, getRefreshToken, ApiError } from '../lib/api';

export type UserRole = 'admin' | 'dealer' | 'broker' | 'customer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

interface LoginResponse {
  access_token?: string;
  accessToken?: string;
  refreshToken?: string;
  user: AuthUser;
}

type CodeLoginPayload = {
  brokerCode: string;
};

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  hydrated: boolean;
  login: (code: string) => Promise<void>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  token: null,
  hydrated: false,

  login: async (code) => {
    const res = await post<LoginResponse, CodeLoginPayload>(
      '/auth/login',
      { brokerCode: code },
    );
    const token = res.accessToken ?? res.access_token;
    if (!token) {
      throw new ApiError('Login response missing token', 500);
    }

    if (res.user.role !== 'broker' && res.user.role !== 'customer') {
      throw new ApiError('Mobile access is only available for brokers and customers', 403);
    }

    await saveToken(token);
    if (res.refreshToken) {
      await saveRefreshToken(res.refreshToken);
    }
    set({ user: res.user, token, hydrated: true });
  },

  logout: async () => {
    const refreshToken = await getRefreshToken();
    if (refreshToken) {
      void post('/auth/logout', { refreshToken }).catch(() => {});
    }
    await clearToken();
    set({ user: null, token: null });
  },

  restoreSession: async () => {
    const token = await getToken();

    if (!token) {
      set({ user: null, token: null, hydrated: true });
      return;
    }

    // Hydrate immediately so the app can render while the profile check happens in the background.
    set({ token, hydrated: true });

    try {
      const user = await get<AuthUser>('/auth/me');
      set((state) => (state.token === token ? { user, token, hydrated: true } : state));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
        await clearToken();
        set({ user: null, token: null, hydrated: true });
        return;
      }

      // Keep the optimistic session when the backend is temporarily unreachable.
      set((state) => (state.token === token ? { hydrated: true } : state));
    }
  },
}));
