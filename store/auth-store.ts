'use client';

import { create } from 'zustand';
import { get, post, ApiError, REFRESH_TOKEN_STORAGE_KEY, SESSION_ID_STORAGE_KEY } from '@/lib/api';
import type { AppRole, AuthResponse } from '@/shared/types';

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
  emailVerifiedAt: string | null;
  createdAt: string;
  impersonatedBy: {
    id: string;
    name: string;
    email: string;
  } | null;
  supportReason: string | null;
};

type LoginPayload = {
  email?: string;
  password?: string;
  brokerCode?: string;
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
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    localStorage.removeItem(SESSION_ID_STORAGE_KEY);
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
      localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
      localStorage.removeItem('token');
      localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
      localStorage.setItem(SESSION_ID_STORAGE_KEY, response.session.id);
    }

    set({ token: 'cookie-session', user: response.user, hydrated: true });
  },

  logout: () => {
    void post('/auth/logout', {}).catch(() => {});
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

    try {
      const user = await get<AuthUser>('/auth/me');
      set({ user, token: 'cookie-session', hydrated: true });
    } catch (error) {
      clearSession();
      set({ user: null, token: null, hydrated: true });

      if (error instanceof ApiError && error.status !== 401 && error.status !== 404) {
        logAuthError('Failed to restore session.', error);
      }
    }
  }
}));
