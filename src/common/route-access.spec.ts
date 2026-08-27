import { APP_ROUTES, getSidebarRoutesForRole } from '../../shared/app-routes';
import { getDefaultRouteForRole, hasRouteAccess } from '../../shared/role-access';

describe('web route manifest', () => {
  it('keeps route paths unique', () => {
    const paths = APP_ROUTES.map((route) => route.path);

    expect(new Set(paths).size).toBe(paths.length);
  });

  it('uses the customer desk as the customer default landing page', () => {
    expect(getDefaultRouteForRole('customer')).toBe('/customer-desk');
    expect(hasRouteAccess('customer', '/customer-desk')).toBe(true);
    expect(hasRouteAccess('dealer', '/customer-desk')).toBe(false);
  });

  it('keeps notifications available to every signed-in role and operations admin-only', () => {
    expect(hasRouteAccess('admin', '/notifications')).toBe(true);
    expect(hasRouteAccess('dealer', '/notifications')).toBe(true);
    expect(hasRouteAccess('broker', '/notifications')).toBe(true);
    expect(hasRouteAccess('customer', '/notifications')).toBe(true);

    expect(hasRouteAccess('admin', '/operations')).toBe(true);
    expect(hasRouteAccess('dealer', '/operations')).toBe(false);
    expect(hasRouteAccess('broker', '/operations')).toBe(false);
    expect(hasRouteAccess('customer', '/operations')).toBe(false);
  });

  it('removes admin access to auction accounts and live auctions', () => {
    expect(hasRouteAccess('admin', '/auction-accounts')).toBe(false);
    expect(hasRouteAccess('admin', '/live-bidding')).toBe(false);
    expect(hasRouteAccess('admin', '/auction-accounts/assignments')).toBe(false);
    expect(hasRouteAccess('admin', '/brokers/access')).toBe(false);
    expect(hasRouteAccess('dealer', '/auction-accounts')).toBe(true);
    expect(hasRouteAccess('broker', '/live-bidding')).toBe(true);
  });

  it('keeps customer sidebar links aligned with access control', () => {
    const customerRoutes = getSidebarRoutesForRole('customer');

    expect(customerRoutes.map((route) => route.path)).toEqual([
      '/customer-desk',
      '/vehicle-search',
      '/saved-searches',
      '/profile',
      '/notifications',
      '/my-bids',
      '/my-purchases',
      '/my-vehicles',
      '/vehicle-gallery',
    ]);

    for (const route of customerRoutes) {
      expect(hasRouteAccess('customer', route.path)).toBe(true);
    }
  });
});
