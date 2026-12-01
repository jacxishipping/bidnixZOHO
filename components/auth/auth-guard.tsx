"use client";

import { ReactNode, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AUTH_EXPIRED_EVENT } from "@/lib/api";
import { hasLocalSessionHint, useAuthStore } from "@/store/auth-store";
import { getDefaultRouteForRole, hasRouteAccess } from "@/lib/role-access";

type AuthGuardProps = {
  children: ReactNode;
};

const LOGIN_ROUTE = "/login";
const PUBLIC_ROUTES = new Set([
  "/",
  "/login",
  "/reset-password",
  "/verify-email",
  "/vehicle-search",
]);

const isPublicRoute = (pathname: string) =>
  pathname === "/" ||
  pathname === "/vehicle-search" ||
  pathname.startsWith("/vehicle-search/");

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    user,
    token,
    hydrated,
    sessionChecked,
    restoreSession,
    skipPublicSessionRestore,
  } = useAuthStore();

  useEffect(() => {
    const onAuthExpired = () => {
      useAuthStore.setState({
        user: null,
        token: null,
        hydrated: true,
        sessionChecked: true,
      });

      if (
        !isPublicRoute(window.location.pathname) &&
        !PUBLIC_ROUTES.has(window.location.pathname)
      ) {
        router.replace(LOGIN_ROUTE);
      }
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);

    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
    };
  }, [router]);

  useEffect(() => {
    if (!pathname) {
      return;
    }

    const isCurrentPublic =
      PUBLIC_ROUTES.has(pathname) || isPublicRoute(pathname);

    if (isCurrentPublic && !hasLocalSessionHint()) {
      if (!hydrated) {
        skipPublicSessionRestore();
      }
      return;
    }

    if (!sessionChecked) {
      void restoreSession().catch((error) => {
        console.error("Unexpected restoreSession failure.", error);
      });
    }
  }, [
    hydrated,
    pathname,
    restoreSession,
    sessionChecked,
    skipPublicSessionRestore,
  ]);

  useEffect(() => {
    if (!pathname) {
      return;
    }

    const isLoginRoute = pathname === LOGIN_ROUTE;
    const isCurrentPublicRoute =
      PUBLIC_ROUTES.has(pathname) || isPublicRoute(pathname);
    const isAuthenticated = Boolean(user && token);

    if (!isCurrentPublicRoute && !sessionChecked) {
      return;
    }

    if (!hydrated) {
      return;
    }

    if (!isAuthenticated && !isCurrentPublicRoute) {
      router.replace(LOGIN_ROUTE);
      return;
    }

    if (isAuthenticated && isLoginRoute) {
      router.replace(getDefaultRouteForRole(user?.role));
      return;
    }

    if (
      isAuthenticated &&
      !isLoginRoute &&
      !isCurrentPublicRoute &&
      !hasRouteAccess(user?.role, pathname)
    ) {
      router.replace(getDefaultRouteForRole(user?.role));
    }
  }, [hydrated, pathname, router, sessionChecked, token, user]);

  const isAuthenticated = Boolean(user && token);
  const isCurrentPublicRoute =
    PUBLIC_ROUTES.has(pathname ?? "") || isPublicRoute(pathname ?? "");

  if (!sessionChecked && !isCurrentPublicRoute) {
    return <div className="min-h-screen bg-background" />;
  }

  if (sessionChecked && !isAuthenticated && !isCurrentPublicRoute) {
    return <div className="min-h-screen bg-background" />;
  }

  if (
    sessionChecked &&
    isAuthenticated &&
    !isCurrentPublicRoute &&
    !hasRouteAccess(user?.role, pathname ?? "")
  ) {
    return <div className="min-h-screen bg-background" />;
  }

  return <>{children}</>;
}
