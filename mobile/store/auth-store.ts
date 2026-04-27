import { create } from 'zustand';
import { get, post, saveToken, clearToken, getToken, saveRefreshToken, getRefreshToken, ApiError } from '../lib/api';
import { isMobileAllowedRole, type MobileAppRole } from '../lib/role-access';

export type UserRole = 'admin' | MobileAppRole;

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

type AccountLoginPayload = {
  email: string;
  password: string;
};

type LoginPayload = CodeLoginPayload | AccountLoginPayload;

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  hydrated: boolean;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
  setUser: (user: AuthUser | null) => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  token: null,
  hydrated: false,

  login: async (payload) => {
    const res = await post<LoginResponse, LoginPayload>('/auth/login', payload);
    const token = res.accessToken ?? res.access_token;
    if (!token) {
      throw new ApiError('Login response missing token', 500);
    }

    if (!isMobileAllowedRole(res.user.role)) {
      throw new ApiError('Mobile access is only available for brokers, dealers, and customers', 403);
    }

    await saveToken(token);
    if (res.refreshToken) {
      await saveRefreshToken(res.refreshToken);
    }
    set({ user: res.user, token, hydrated: true });
    return res.user;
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
    try {
      const token = await getToken();

      if (!token) {
        set({ user: null, token: null, hydrated: true });
        return;
      }

      // Hydrate immediately so the app can render while the profile check happens in the background.
      set({ token, hydrated: true });

      try {
        const user = await get<AuthUser>('/auth/me');

        if (!isMobileAllowedRole(user.role)) {
          await clearToken();
          set({ user: null, token: null, hydrated: true });
          return;
        }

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
    } catch (err) {
      await clearToken();
      set({ user: null, token: null, hydrated: true });
    }
  },

  setUser: (user) => {
    set((state) => ({ ...state, user }));
  },
}));
