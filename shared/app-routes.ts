import type { AppRole } from './types';

export type AppRouteIcon =
  | 'activity'
  | 'analytics'
  | 'auctionAccounts'
  | 'bids'
  | 'customers'
  | 'dashboard'
  | 'dealers'
  | 'invoices'
  | 'notifications'
  | 'operations'
  | 'payments'
  | 'profile'
  | 'purchases'
  | 'settings'
  | 'vehicles'
  | 'liveLanes'
  | 'watchlist';

export type AppRoute = {
  path: string;
  label: string;
  roles: AppRole[];
  navIcon?: AppRouteIcon;
  defaultForRoles?: AppRole[];
};

export const APP_ROUTES: AppRoute[] = [
  { path: '/', label: 'Overview', roles: ['admin', 'dealer'], navIcon: 'dashboard', defaultForRoles: ['admin', 'dealer'] },
  { path: '/broker-dashboard', label: 'Broker Dashboard', roles: ['broker'], navIcon: 'dashboard', defaultForRoles: ['broker'] },
  { path: '/customer-desk', label: 'My Desk', roles: ['customer'], navIcon: 'dashboard', defaultForRoles: ['customer'] },
  { path: '/vehicle-search', label: 'Vehicle Search', roles: ['admin', 'dealer', 'broker', 'customer'], navIcon: 'vehicles' },
  { path: '/watchlist', label: 'Watchlist', roles: ['admin', 'dealer', 'broker'], navIcon: 'watchlist' },
  { path: '/profile', label: 'Profile', roles: ['admin', 'dealer', 'broker', 'customer'], navIcon: 'profile' },
  { path: '/notifications', label: 'Notifications', roles: ['admin', 'dealer', 'broker', 'customer'], navIcon: 'notifications' },
  { path: '/dealers', label: 'Dealers', roles: ['admin'], navIcon: 'dealers' },
  { path: '/analytics', label: 'Analytics', roles: ['admin'], navIcon: 'analytics' },
  { path: '/diagnostics', label: 'Diagnostics', roles: ['admin'], navIcon: 'operations' },
  { path: '/operations', label: 'Operations', roles: ['admin'], navIcon: 'operations' },
  { path: '/auction-accounts', label: 'Auction Accounts', roles: ['admin', 'dealer', 'broker'], navIcon: 'auctionAccounts' },
  { path: '/brokers', label: 'Brokers', roles: ['admin', 'dealer'], navIcon: 'customers' },
  { path: '/customers', label: 'Customers', roles: ['dealer', 'broker'], navIcon: 'customers' },
  { path: '/vehicles', label: 'Vehicles', roles: ['admin', 'dealer', 'broker'], navIcon: 'vehicles' },
  { path: '/bids', label: 'Bids', roles: ['admin', 'dealer', 'broker'], navIcon: 'bids' },
  { path: '/live-lanes', label: 'Live Lanes', roles: ['dealer', 'broker'], navIcon: 'liveLanes' },
  { path: '/purchases', label: 'Purchases', roles: ['admin', 'dealer'], navIcon: 'purchases' },
  { path: '/invoices', label: 'Invoices', roles: ['admin', 'dealer', 'broker'], navIcon: 'invoices' },
  { path: '/payments', label: 'Payments', roles: ['admin', 'dealer', 'broker'], navIcon: 'payments' },
  { path: '/activity', label: 'Activity', roles: ['admin', 'dealer', 'broker'], navIcon: 'activity' },
  { path: '/settings', label: 'Settings', roles: ['admin', 'dealer'], navIcon: 'settings' },
  { path: '/my-bids', label: 'My Bids', roles: ['customer'], navIcon: 'bids' },
  { path: '/my-purchases', label: 'My Purchases', roles: ['customer'], navIcon: 'invoices' },
  { path: '/my-vehicles', label: 'My Vehicles', roles: ['customer'], navIcon: 'vehicles' },
];

export const ROUTE_PERMISSIONS: Record<string, AppRole[]> = Object.fromEntries(
  APP_ROUTES.map((route) => [route.path, route.roles]),
) as Record<string, AppRole[]>;

export const DEFAULT_ROUTE_BY_ROLE = APP_ROUTES.reduce((defaults, route) => {
  for (const role of route.defaultForRoles ?? []) {
    defaults[role] = route.path;
  }

  return defaults;
}, {} as Record<AppRole, string>);

export const getSidebarRoutesForRole = (role: AppRole | undefined) => {
  if (!role) {
    return [];
  }

  return APP_ROUTES.filter((route) => route.navIcon && route.roles.includes(role));
};