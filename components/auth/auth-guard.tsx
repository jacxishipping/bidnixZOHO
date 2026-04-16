'use client';

import { ReactNode, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AUTH_EXPIRED_EVENT } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { getDefaultRouteForRole, hasRouteAccess } from '@/lib/role-access';

type AuthGuardProps = {
  children: ReactNode;
};

const LOGIN_ROUTE = '/login';

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, hydrated, restoreSession } = useAuthStore();

  useEffect(() => {
    const onAuthExpired = () => {
      useAuthStore.setState({ user: null, token: null, hydrated: true });

      if (window.location.pathname !== LOGIN_ROUTE) {
        router.replace(LOGIN_ROUTE);
      }
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);

    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
    };
  }, [router]);

  useEffect(() => {
    if (!hydrated) {
      void restoreSession().catch((error) => {
        console.error('Unexpected restoreSession failure.', error);
      });
    }
  }, [hydrated, restoreSession]);

  useEffect(() => {
    if (!hydrated || !pathname) {
      return;
    }

    const isLoginRoute = pathname === LOGIN_ROUTE;
    const isAuthenticated = Boolean(user && token);

    if (!isAuthenticated && !isLoginRoute) {
      router.replace(LOGIN_ROUTE);
      return;
    }

    if (isAuthenticated && isLoginRoute) {
      router.replace(getDefaultRouteForRole(user?.role));
      return;
    }

    if (isAuthenticated && !isLoginRoute && !hasRouteAccess(user?.role, pathname)) {
      router.replace(getDefaultRouteForRole(user?.role));
    }
  }, [hydrated, pathname, router, token, user]);

  if (!hydrated) {
    return <div className="min-h-screen bg-background" />;
  }

  const isAuthenticated = Boolean(user && token);
  const isLoginRoute = pathname === LOGIN_ROUTE;

  if (!isAuthenticated && !isLoginRoute) {
    return <div className="min-h-screen bg-background" />;
  }

  if (isAuthenticated && !isLoginRoute && !hasRouteAccess(user?.role, pathname ?? '')) {
    return <div className="min-h-screen bg-background" />;
  }

  return <>{children}</>;
}
