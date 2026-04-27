import type { AppRole } from '@/shared/types';

import { DEFAULT_ROUTE_BY_ROLE, ROUTE_PERMISSIONS } from './app-routes';

export type { AppRole } from '@/shared/types';

export { DEFAULT_ROUTE_BY_ROLE, ROUTE_PERMISSIONS };

export const hasRouteAccess = (role: string | undefined, pathname: string) => {
  if (!role) {
    return false;
  }

  const matchedRoute = Object.keys(ROUTE_PERMISSIONS)
    .sort((a, b) => b.length - a.length)
    .find((route) => pathname === route || pathname.startsWith(`${route}/`));

  if (!matchedRoute) {
    return role === 'admin';
  }

  return ROUTE_PERMISSIONS[matchedRoute].includes(role as AppRole);
};

export const getDefaultRouteForRole = (role: string | undefined) => {
  if (!role) {
    return '/login';
  }

  return DEFAULT_ROUTE_BY_ROLE[role as AppRole] ?? '/';
};
