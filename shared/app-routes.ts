import type { AppRole } from './types';

export type AppRouteIcon =
  | 'activity'
  | 'analytics'
  | 'auctionAccounts'
  | 'bids'
  | 'brokers'
  | 'customers'
  | 'dashboard'
  | 'dealers'
  | 'invoices'
  | 'liveBidding'
  | 'notifications'
  | 'operations'
  | 'payments'
  | 'profile'
  | 'purchases'
  | 'savedSearches'
  | 'settings'
  | 'vehicles'
  | 'watchlist';

export type NavGroup =
  | 'monitoring'
  | 'accounts'
  | 'transactions'
  | 'users'
  | 'admin'
  | 'personal'
  | 'other';

export type AppRoute = {
  path: string;
  label: string;
  roles: AppRole[];
  navIcon?: AppRouteIcon;
  defaultForRoles?: AppRole[];
  navGroup?: NavGroup;
  mobilePriority?: boolean;
};

export const APP_ROUTES: AppRoute[] = [
  {
    path: '/dashboard',
    label: 'Overview',
    roles: ['admin', 'dealer'],
    navIcon: 'dashboard',
    defaultForRoles: ['admin', 'dealer'],
    navGroup: 'monitoring',
  },
  {
    path: '/broker-dashboard',
    label: 'Control Center',
    roles: ['broker'],
    navIcon: 'dashboard',
    defaultForRoles: ['broker'],
    navGroup: 'monitoring',
  },
  {
    path: '/customer-desk',
    label: 'My Desk',
    roles: ['customer'],
    navIcon: 'dashboard',
    defaultForRoles: ['customer'],
    navGroup: 'monitoring',
  },
  {
    path: '/vehicle-search',
    label: 'Vehicle Search',
    roles: ['admin', 'dealer', 'broker', 'customer'],
    navIcon: 'vehicles',
    navGroup: 'monitoring',
  },
  {
    path: '/watchlist',
    label: 'Watchlist',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'watchlist',
    navGroup: 'personal',
    mobilePriority: true,
  },
  {
    path: '/saved-searches',
    label: 'Saved Searches',
    roles: ['broker', 'customer'],
    navIcon: 'savedSearches',
    navGroup: 'personal',
    mobilePriority: true,
  },
  {
    path: '/profile',
    label: 'Profile',
    roles: ['admin', 'dealer', 'broker', 'customer'],
    navIcon: 'profile',
    navGroup: 'personal',
  },
  {
    path: '/notifications',
    label: 'Alerts',
    roles: ['admin', 'dealer', 'broker', 'customer'],
    navIcon: 'notifications',
    navGroup: 'personal',
    mobilePriority: true,
  },
  { path: '/dealers', label: 'Dealers', roles: ['admin'], navIcon: 'dealers', navGroup: 'users' },
  {
    path: '/analytics',
    label: 'Analytics',
    roles: ['admin'],
    navIcon: 'analytics',
    navGroup: 'monitoring',
  },
  {
    path: '/diagnostics',
    label: 'Diagnostics',
    roles: ['admin'],
    navIcon: 'operations',
    navGroup: 'monitoring',
  },
  {
    path: '/operations',
    label: 'Operations',
    roles: ['admin'],
    navIcon: 'operations',
    navGroup: 'admin',
  },
  {
    path: '/auction-accounts',
    label: 'Auction Accounts',
    roles: ['dealer', 'broker'],
    navIcon: 'auctionAccounts',
    navGroup: 'accounts',
  },
  {
    path: '/auction-accounts/assignments',
    label: 'Assignments',
    roles: ['dealer', 'broker'],
    navIcon: 'auctionAccounts',
    navGroup: 'accounts',
  },
  {
    path: '/brokers',
    label: 'Brokers',
    roles: ['admin', 'dealer'],
    navIcon: 'brokers',
    navGroup: 'users',
  },
  {
    path: '/brokers/access',
    label: 'Broker Access',
    roles: ['dealer'],
    navIcon: 'brokers',
    navGroup: 'accounts',
  },
  {
    path: '/customers',
    label: 'Customers',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'customers',
    navGroup: 'users',
  },
  {
    path: '/vehicles',
    label: 'Vehicles',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'vehicles',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/bids',
    label: 'Pre-bids & Bids',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'bids',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/live-bidding',
    label: 'Live Auctions',
    roles: ['dealer', 'broker'],
    navIcon: 'liveBidding',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/purchases',
    label: 'Purchases',
    roles: ['admin', 'dealer'],
    navIcon: 'purchases',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/invoices',
    label: 'Invoices',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'invoices',
    navGroup: 'transactions',
  },
  {
    path: '/payments',
    label: 'Payments',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'payments',
    navGroup: 'transactions',
  },
  {
    path: '/activity',
    label: 'Activity',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'activity',
    navGroup: 'monitoring',
  },
  {
    path: '/settings',
    label: 'Settings',
    roles: ['admin', 'dealer', 'broker'],
    navIcon: 'settings',
    navGroup: 'accounts',
  },
  {
    path: '/my-bids',
    label: 'My Bids',
    roles: ['customer'],
    navIcon: 'bids',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/my-purchases',
    label: 'My Purchases',
    roles: ['customer'],
    navIcon: 'invoices',
    navGroup: 'transactions',
    mobilePriority: true,
  },
  {
    path: '/my-vehicles',
    label: 'My Vehicles',
    roles: ['customer'],
    navIcon: 'vehicles',
    navGroup: 'users',
  },
  {
    path: '/vehicle-gallery',
    label: 'Vehicle Gallery',
    roles: ['admin', 'dealer', 'broker', 'customer'],
    navIcon: 'vehicles',
    navGroup: 'users',
  },
];

export const ROUTE_PERMISSIONS: Record<string, AppRole[]> = Object.fromEntries(
  APP_ROUTES.map((route) => [route.path, route.roles]),
) as Record<string, AppRole[]>;

export const DEFAULT_ROUTE_BY_ROLE = APP_ROUTES.reduce(
  (defaults, route) => {
    for (const role of route.defaultForRoles ?? []) {
      defaults[role] = route.path;
    }

    return defaults;
  },
  {} as Record<AppRole, string>,
);

export const getSidebarRoutesForRole = (role: AppRole | undefined) => {
  if (!role) {
    return [];
  }

  return APP_ROUTES.filter((route) => route.navIcon && route.roles.includes(role));
};

export const NAV_GROUP_LABELS: Record<NavGroup, string> = {
  monitoring: 'Monitoring',
  transactions: 'Transactions',
  accounts: 'Accounts',
  users: 'Users',
  admin: 'Admin',
  personal: 'Personal',
  other: 'More',
};
