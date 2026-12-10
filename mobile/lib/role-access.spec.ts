import {
  canAccessRealtimeCopartAuctions,
  canManageCustomers,
  canManageWatchlist,
  getDefaultMobileRouteForRole,
  isCustomerRole,
  isMobileAllowedRole,
} from './role-access';

const allowedRoles = ['admin', 'broker', 'dealer', 'customer'] as const;

describe('isMobileAllowedRole', () => {
  it.each(allowedRoles)('accepts the %s role', (role) => {
    expect(isMobileAllowedRole(role)).toBe(true);
  });

  it.each([undefined, '', 'guest', 'ADMIN'])('rejects %p', (role) => {
    expect(isMobileAllowedRole(role)).toBe(false);
  });
});

describe('canAccessRealtimeCopartAuctions', () => {
  it.each(['admin', 'broker', 'dealer'])('allows %s', (role) => {
    expect(canAccessRealtimeCopartAuctions(role)).toBe(true);
  });

  it.each([undefined, 'customer', 'guest'])('denies %p', (role) => {
    expect(canAccessRealtimeCopartAuctions(role)).toBe(false);
  });
});

describe('getDefaultMobileRouteForRole', () => {
  it.each(['admin', 'broker', 'dealer'])('sends %s to the dashboard', (role) => {
    expect(getDefaultMobileRouteForRole(role)).toBe('/(tabs)/dashboard');
  });

  it('sends customers to their bids', () => {
    expect(getDefaultMobileRouteForRole('customer')).toBe('/(tabs)/bids');
  });

  it.each([undefined, 'guest'])('sends %p to login', (role) => {
    expect(getDefaultMobileRouteForRole(role)).toBe('/(auth)/login');
  });
});

describe('isCustomerRole', () => {
  it('is true only for customers', () => {
    expect(isCustomerRole('customer')).toBe(true);
    expect(isCustomerRole('admin')).toBe(false);
    expect(isCustomerRole(undefined)).toBe(false);
  });
});

describe('canManageCustomers', () => {
  it.each(['admin', 'broker', 'dealer'])('allows %s', (role) => {
    expect(canManageCustomers(role)).toBe(true);
  });

  it.each([undefined, 'customer'])('denies %p', (role) => {
    expect(canManageCustomers(role)).toBe(false);
  });
});

describe('canManageWatchlist', () => {
  it.each(allowedRoles)('allows %s', (role) => {
    expect(canManageWatchlist(role)).toBe(true);
  });

  it('denies unknown roles', () => {
    expect(canManageWatchlist(undefined)).toBe(false);
    expect(canManageWatchlist('guest')).toBe(false);
  });
});
