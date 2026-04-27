'use client';

import { create } from 'zustand';
import { get, post, ApiError } from '@/lib/api';
import type { AppRole } from '@/lib/role-access';

export const ACCESS_TOKEN_STORAGE_KEY = 'accessToken';

const logAuthError = (context: string, error: unknown) => {
  if (typeof console === 'undefined') {
    return;
  }

  console.error(context, error);
};

type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  createdAt: string;
};

type LoginPayload = {
  email?: string;
  password?: string;
  brokerCode?: string;
};

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
};

type AuthState = {
  user: AuthUser | null;
  token: string | null;
  hydrated: boolean;
  setUser: (user: AuthUser | null) => void;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => void;
  restoreSession: () => Promise<void>;
};

const clearSession = () => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
  }
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  hydrated: false,

  setUser: (user) => {
    set({ user });
  },

  login: async (payload) => {
    const response = await post<AuthResponse, LoginPayload>('/auth/login', payload);

    if (typeof window !== 'undefined') {
      localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, response.accessToken);
      localStorage.setItem('refreshToken', response.refreshToken);
    }

    set({ token: response.accessToken, user: response.user, hydrated: true });
  },

  logout: () => {
    if (typeof window !== 'undefined') {
      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        void post('/auth/logout', { refreshToken }).catch(() => {});
      }
    }
    clearSession();
    set({ user: null, token: null });

    if (typeof window !== 'undefined') {
      window.location.assign('/login');
    }
  },

  restoreSession: async () => {
    if (typeof window === 'undefined') {
      return;
    }

    const token = localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) ?? localStorage.getItem('token');

    if (!token) {
      set({ user: null, token: null, hydrated: true });
      return;
    }

    localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    set({ token });

    try {
      const user = await get<AuthUser>('/auth/me');
      set({ user, token, hydrated: true });
    } catch (error) {
      clearSession();
      set({ user: null, token: null, hydrated: true });

      if (error instanceof ApiError && error.status !== 401 && error.status !== 404) {
        logAuthError('Failed to restore session.', error);
      }
    }
  }
}));
