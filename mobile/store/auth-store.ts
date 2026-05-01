import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { get, post, saveToken, clearToken, getToken, saveRefreshToken, getRefreshToken, refreshSession, ApiError } from '../lib/api';
import { isMobileAllowedRole, type MobileAppRole } from '../lib/role-access';

export type UserRole = 'admin' | MobileAppRole;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** True when at least one active grant for this customer requires a logout code. */
  requiresLogoutCode?: boolean;
}

const USER_KEY = 'jxbidding_auth_user';

const userStore = Platform.OS === 'web'
  ? {
      getItem: async () => {
        try {
          return localStorage.getItem(USER_KEY);
        } catch {
          return null;
        }
      },
      setItem: async (value: string) => {
        try {
          localStorage.setItem(USER_KEY, value);
        } catch {}
      },
      deleteItem: async () => {
        try {
          localStorage.removeItem(USER_KEY);
        } catch {}
      },
    }
  : {
      getItem: (key: string) => SecureStore.getItemAsync(key),
      setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
      deleteItem: (key: string) => SecureStore.deleteItemAsync(key),
    };

const saveUser = async (user: AuthUser) => {
  await userStore.setItem(USER_KEY, JSON.stringify(user));
};

const clearStoredUser = async () => {
  await userStore.deleteItem(USER_KEY);
};

const getStoredUser = async (): Promise<AuthUser | null> => {
  try {
    const raw = await userStore.getItem(USER_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<AuthUser>;

    if (
      typeof parsed?.id !== 'string'
      || typeof parsed?.name !== 'string'
      || typeof parsed?.email !== 'string'
      || !isMobileAllowedRole(parsed?.role)
    ) {
      return null;
    }

    return {
      id: parsed.id,
      name: parsed.name,
      email: parsed.email,
      role: parsed.role,
    };
  } catch {
    return null;
  }
};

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
  verifyLogoutCode: (code: string) => Promise<boolean>;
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
    await saveUser(res.user);
    set({ user: res.user, token, hydrated: true });
    return res.user;
  },

  logout: async () => {
    const refreshToken = await getRefreshToken();
    if (refreshToken) {
      void post('/auth/logout', { refreshToken }).catch(() => {});
    }
    await clearToken();
    await clearStoredUser();
    set({ user: null, token: null });
  },

  restoreSession: async () => {
    try {
      let token = await getToken();
      const refreshToken = await getRefreshToken();
      const cachedUser = await getStoredUser();

      if (!token && refreshToken) {
        const refreshed = await refreshSession();
        token = refreshed ? await getToken() : null;
      }

      if (!token) {
        await clearStoredUser();
        set({ user: null, token: null, hydrated: true });
        return;
      }

      set({ token, user: cachedUser, hydrated: true });

      try {
        const user = await get<AuthUser>('/auth/me');

        if (!isMobileAllowedRole(user.role)) {
          await clearToken();
          await clearStoredUser();
          set({ user: null, token: null, hydrated: true });
          return;
        }

        await saveUser(user);
        set((state) => (state.token === token ? { user, token, hydrated: true } : state));
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
          await clearToken();
          await clearStoredUser();
          set({ user: null, token: null, hydrated: true });
          return;
        }

        if (!cachedUser) {
          await clearToken();
          await clearStoredUser();
          set({ user: null, token: null, hydrated: true });
          return;
        }

        // Keep the optimistic session when the backend is temporarily unreachable.
        set((state) => (state.token === token ? { user: cachedUser, hydrated: true } : state));
      }
    } catch (err) {
      await clearToken();
      await clearStoredUser();
      set({ user: null, token: null, hydrated: true });
    }
  },

  setUser: (user) => {
    if (user) {
      void saveUser(user);
    } else {
      void clearStoredUser();
    }
    set((state) => ({ ...state, user }));
  },

  verifyLogoutCode: async (code) => {
    try {
      const res = await post<{ valid: boolean }, { code: string }>('/auth/verify-logout-code', { code });
      return res.valid === true;
    } catch {
      return false;
    }
  },
}));
