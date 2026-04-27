export type AppRole = 'admin' | 'dealer' | 'broker' | 'customer';

export const DEFAULT_ROUTE_BY_ROLE: Record<AppRole, string> = {
  admin: '/',
  dealer: '/',
  broker: '/broker-dashboard',
  customer: '/my-bids',
};

export const ROUTE_PERMISSIONS: Record<string, AppRole[]> = {
  '/': ['admin', 'dealer'],
  '/broker-dashboard': ['broker'],
  '/customer-desk': ['customer'],
  '/profile': ['admin', 'dealer', 'broker', 'customer'],
  '/dealers': ['admin'],
  '/analytics': ['admin'],
  '/auction-accounts': ['dealer', 'broker'],
  '/brokers': ['admin', 'dealer'],
  '/customers': ['dealer', 'broker'],
  '/vehicles': ['admin', 'dealer', 'broker'],
  '/bids': ['admin', 'dealer', 'broker'],
  '/live-lanes': ['dealer', 'broker'],
  '/purchases': ['admin', 'dealer'],
  '/invoices': ['admin', 'dealer', 'broker'],
  '/payments': ['admin', 'dealer', 'broker'],
  '/activity': ['admin', 'dealer', 'broker'],
  '/settings': ['admin', 'dealer'],
  '/my-bids': ['customer'],
  '/my-purchases': ['customer'],
  '/my-vehicles': ['customer'],
};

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
