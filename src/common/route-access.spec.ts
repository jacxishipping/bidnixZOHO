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

  it('keeps customer sidebar links aligned with access control', () => {
    const customerRoutes = getSidebarRoutesForRole('customer');

    expect(customerRoutes.map((route) => route.path)).toEqual([
      '/customer-desk',
      '/profile',
      '/my-bids',
      '/my-purchases',
      '/my-vehicles',
    ]);

    for (const route of customerRoutes) {
      expect(hasRouteAccess('customer', route.path)).toBe(true);
    }
  });
});