import {
  APP_ROUTES,
  DEFAULT_ROUTE_BY_ROLE,
  NAV_GROUP_LABELS,
  ROUTE_PERMISSIONS,
  getSidebarRoutesForRole,
} from './app-routes';
import type { AppRole } from './types';

const roles: AppRole[] = ['admin', 'broker', 'dealer', 'customer'];

describe('APP_ROUTES', () => {
  it('has unique paths', () => {
    const paths = APP_ROUTES.map((route) => route.path);

    expect(new Set(paths).size).toBe(paths.length);
  });

  it('gives every route at least one role and a known nav group label', () => {
    for (const route of APP_ROUTES) {
      expect(route.roles.length).toBeGreaterThan(0);
      if (route.navGroup) {
        expect(NAV_GROUP_LABELS[route.navGroup]).toBeTruthy();
      }
    }
  });

  it('exposes the same roles through ROUTE_PERMISSIONS', () => {
    for (const route of APP_ROUTES) {
      expect(ROUTE_PERMISSIONS[route.path]).toEqual(route.roles);
    }
  });

  it('assigns exactly one default route per role', () => {
    expect(DEFAULT_ROUTE_BY_ROLE).toEqual({
      admin: '/dashboard',
      dealer: '/dashboard',
      broker: '/broker-dashboard',
      customer: '/customer-desk',
    });
  });
});

describe('getSidebarRoutesForRole', () => {
  it('returns nothing without a role', () => {
    expect(getSidebarRoutesForRole(undefined)).toEqual([]);
  });

  it.each(roles)('only returns navigable routes for %s', (role) => {
    const routes = getSidebarRoutesForRole(role);

    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(route.roles).toContain(role);
      expect(route.navIcon).toBeTruthy();
    }
  });

  it('includes the role default route in its sidebar', () => {
    for (const role of roles) {
      const paths = getSidebarRoutesForRole(role).map((route) => route.path);

      expect(paths).toContain(DEFAULT_ROUTE_BY_ROLE[role]);
    }
  });

  it('scopes customer navigation to customer routes', () => {
    const paths = getSidebarRoutesForRole('customer').map((route) => route.path);

    expect(paths).toContain('/my-bids');
    expect(paths).toContain('/my-purchases');
    expect(paths).not.toContain('/dealers');
    expect(paths).not.toContain('/live-bidding');
  });
});
