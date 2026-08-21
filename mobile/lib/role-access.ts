import type { Href } from 'expo-router';

export type MobileAppRole = 'admin' | 'broker' | 'dealer' | 'customer';

const MOBILE_ALLOWED_ROLES: MobileAppRole[] = ['admin', 'broker', 'dealer', 'customer'];

const MOBILE_DEFAULT_ROUTE_BY_ROLE: Record<MobileAppRole, Href> = {
  admin: '/(tabs)/dashboard',
  broker: '/(tabs)/dashboard',
  dealer: '/(tabs)/dashboard',
  customer: '/(tabs)/bids',
};

export const isMobileAllowedRole = (role: string | undefined): role is MobileAppRole =>
  Boolean(role && MOBILE_ALLOWED_ROLES.includes(role as MobileAppRole));

export const canAccessRealtimeCopartAuctions = (role: string | undefined) =>
  role === 'admin' || role === 'broker' || role === 'dealer';

export const getDefaultMobileRouteForRole = (role: string | undefined): Href => {
  if (!isMobileAllowedRole(role)) {
    return '/(auth)/login';
  }

  return MOBILE_DEFAULT_ROUTE_BY_ROLE[role];
};

export const isCustomerRole = (role: string | undefined): boolean => role === 'customer';

export const canManageCustomers = (role: string | undefined): boolean =>
  role === 'admin' || role === 'broker' || role === 'dealer';

export const canManageWatchlist = (role: string | undefined): boolean => isMobileAllowedRole(role);
