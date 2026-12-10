import { getDefaultRouteForRole, hasRouteAccess } from './role-access';

describe('hasRouteAccess', () => {
  it('denies access without a role', () => {
    expect(hasRouteAccess(undefined, '/dashboard')).toBe(false);
    expect(hasRouteAccess('', '/dashboard')).toBe(false);
  });

  it('checks exact route matches', () => {
    expect(hasRouteAccess('broker', '/bids')).toBe(true);
    expect(hasRouteAccess('customer', '/bids')).toBe(false);
    expect(hasRouteAccess('dealer', '/live-bidding')).toBe(true);
  });

  it('matches nested paths by prefix', () => {
    expect(hasRouteAccess('dealer', '/bids/123')).toBe(true);
    expect(hasRouteAccess('customer', '/my-bids/42')).toBe(true);
  });

  it('prefers the most specific route prefix', () => {
    // /auction-accounts/assignments is dealer+broker, the nested path must not
    // fall back to the /auction-accounts permissions.
    expect(hasRouteAccess('dealer', '/auction-accounts/assignments/5')).toBe(true);
    expect(hasRouteAccess('customer', '/auction-accounts/assignments/5')).toBe(false);
  });

  it('does not match a route prefix without a segment boundary', () => {
    // /bids-archive is not /bids, so only admins get through on unknown routes.
    expect(hasRouteAccess('broker', '/bids-archive')).toBe(false);
    expect(hasRouteAccess('admin', '/bids-archive')).toBe(true);
  });

  it('restricts unknown routes to admins', () => {
    expect(hasRouteAccess('admin', '/some-new-page')).toBe(true);
    expect(hasRouteAccess('dealer', '/some-new-page')).toBe(false);
    expect(hasRouteAccess('broker', '/some-new-page')).toBe(false);
    expect(hasRouteAccess('customer', '/some-new-page')).toBe(false);
  });
});

describe('getDefaultRouteForRole', () => {
  it('sends anonymous users to login', () => {
    expect(getDefaultRouteForRole(undefined)).toBe('/login');
    expect(getDefaultRouteForRole('')).toBe('/login');
  });

  it.each([
    ['admin', '/dashboard'],
    ['dealer', '/dashboard'],
    ['broker', '/broker-dashboard'],
    ['customer', '/customer-desk'],
  ])('sends %s to %s', (role, expected) => {
    expect(getDefaultRouteForRole(role)).toBe(expected);
  });

  it('falls back to the root for unknown roles', () => {
    expect(getDefaultRouteForRole('guest')).toBe('/');
  });
});
