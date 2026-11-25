'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState, type ComponentType } from 'react';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Bell,
  CarFront,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  Gavel,
  Heart,
  Key,
  LayoutDashboard,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Store,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import {
  getSidebarRoutesForRole,
  NAV_GROUP_LABELS,
  type AppRoute,
  type AppRouteIcon,
  type NavGroup,
} from '@/lib/app-routes';
import { useUiStore } from '@/store/ui-store';
import { useAuthStore } from '@/store/auth-store';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const iconMap: Record<AppRouteIcon, ComponentType<{ size?: number; className?: string }>> = {
  activity: Activity,
  analytics: BarChart3,
  auctionAccounts: Key,
  bids: Gavel,
  brokers: Users,
  customers: Users,
  dashboard: LayoutDashboard,
  dealers: Store,
  invoices: FileText,
  liveBidding: Radio,
  notifications: Bell,
  operations: ShieldCheck,
  payments: CreditCard,
  profile: UserRound,
  purchases: CarFront,
  savedSearches: Search,
  settings: Settings,
  vehicles: CarFront,
  watchlist: Heart,
};

type SidebarProps = {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
};

type SidebarContentProps = {
  pathname: string;
  collapsed: boolean;
  userRole: string | undefined;
  onLinkClick?: () => void;
  showBranding?: boolean;
  mobile?: boolean;
};

function NavItem({
  route,
  pathname,
  collapsed,
  onLinkClick,
}: {
  route: AppRoute;
  pathname: string;
  collapsed: boolean;
  onLinkClick?: () => void;
}) {
  const Icon = route.navIcon ? iconMap[route.navIcon] : LayoutDashboard;
  const href = route.path;
  const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <Link
      href={href}
      title={collapsed ? route.label : undefined}
      onClick={onLinkClick}
      className={cn(
        'focus-visible:ring-gold group relative flex w-full items-center overflow-hidden rounded-xl border px-3 py-2.5 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2',
        isActive
          ? 'bg-primaryLight border-gold/20 text-textPrimary border shadow-[0_10px_24px_rgba(212,160,23,0.12)]'
          : 'text-textSecondary hover:border-border hover:bg-card hover:text-textPrimary border-transparent bg-transparent',
        collapsed ? 'justify-center' : 'gap-3',
      )}
    >
      {isActive ? (
        <div className="bg-gold absolute left-0 top-1/2 h-10 w-1 -translate-y-1/2 rounded-r-md shadow-[0_0_12px_rgba(212,160,23,0.45)]" />
      ) : null}

      <span
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-all duration-200',
          isActive
            ? 'border-gold/30 bg-card text-gold'
            : 'border-border/70 bg-background text-textSecondary group-hover:border-gold/20 group-hover:bg-card group-hover:text-textPrimary',
        )}
      >
        <Icon
          size={18}
          className={cn('transition-transform duration-200', isActive && 'scale-110')}
        />
      </span>

      <span className={cn(collapsed && 'hidden', 'min-w-0 flex-1 truncate')}>{route.label}</span>
      {!collapsed && isActive ? (
        <span className="bg-gold h-2 w-2 rounded-full shadow-[0_0_10px_rgba(212,160,23,0.45)]" />
      ) : null}
    </Link>
  );
}

function SidebarContent({
  pathname,
  collapsed,
  userRole,
  onLinkClick,
  showBranding = true,
  mobile = false,
}: SidebarContentProps) {
  const allItems = getSidebarRoutesForRole(
    userRole as Parameters<typeof getSidebarRoutesForRole>[0],
  );
  const groupOrder: NavGroup[] = [
    'monitoring',
    'transactions',
    'users',
    'accounts',
    'personal',
    'admin',
  ];
  const orderedGroups = useMemo(() => {
    const grouped = new Map<NavGroup, AppRoute[]>();

    for (const route of allItems) {
      const group = route.navGroup ?? 'other';
      if (!grouped.has(group)) grouped.set(group, []);
      grouped.get(group)!.push(route);
    }

    const groups: Array<{ key: NavGroup; label: string; routes: AppRoute[] }> = [];

    for (const groupKey of groupOrder) {
      const routes = grouped.get(groupKey);
      if (routes?.length) {
        groups.push({ key: groupKey, label: NAV_GROUP_LABELS[groupKey], routes });
      }
    }

    const otherRoutes = grouped.get('other');
    if (otherRoutes?.length) {
      groups.push({ key: 'other', label: 'Other', routes: otherRoutes });
    }

    return groups;
  }, [allItems]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (mobile || collapsed) {
      return;
    }

    setOpenGroups((current) => {
      const next = { ...current };
      let changed = false;

      for (const group of orderedGroups) {
        if (next[group.key] === undefined) {
          next[group.key] = true;
          changed = true;
        }

        const hasActiveRoute = group.routes.some((route) =>
          route.path === '/' ? pathname === '/' : pathname.startsWith(route.path),
        );
        if (hasActiveRoute && !next[group.key]) {
          next[group.key] = true;
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [collapsed, mobile, orderedGroups, pathname]);

  if (mobile) {
    // On mobile: priority items first, then divider, then rest
    const priorityItems = allItems.filter((r) => r.mobilePriority);
    const otherItems = allItems.filter((r) => !r.mobilePriority);

    return (
      <>
        {showBranding ? (
          <div className="border-border bg-card mb-6 rounded-2xl border p-4 shadow-sm">
            <div className="text-textPrimary flex items-center gap-3 text-lg font-bold tracking-tight">
              <div className="bg-gold flex h-10 w-10 items-center justify-center rounded-xl text-black shadow-[0_12px_24px_rgba(212,160,23,0.22)]">
                <Radio size={14} className="font-bold" />
              </div>
              <div>
                JX<span className="text-gold">bidding</span>
                <p className="text-textSecondary text-[11px] font-semibold uppercase tracking-[0.24em]">
                  Command Center
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <nav
          className="sidebar-scrollbar flex-1 space-y-1.5 overflow-y-auto pr-1"
          aria-label="Primary navigation"
        >
          {priorityItems.length > 0 ? (
            <>
              <div className="mb-2 flex items-center gap-3 px-3">
                <span className="text-textSecondary text-[10px] font-semibold uppercase tracking-[0.24em]">
                  Quick Access
                </span>
                <span className="bg-border h-px flex-1" />
              </div>
              {priorityItems.map((route) => (
                <Fragment key={route.path}>
                  <NavItem
                    route={route}
                    pathname={pathname}
                    collapsed={false}
                    onLinkClick={onLinkClick}
                  />
                </Fragment>
              ))}
              {otherItems.length > 0 ? <div className="border-border my-3 border-t" /> : null}
            </>
          ) : null}
          {otherItems.map((route) => (
            <Fragment key={route.path}>
              <NavItem
                route={route}
                pathname={pathname}
                collapsed={false}
                onLinkClick={onLinkClick}
              />
            </Fragment>
          ))}
        </nav>
      </>
    );
  }

  return (
    <>
      {showBranding ? (
        <div
          className={cn(
            'border-border bg-card mb-5 rounded-2xl border p-3 shadow-sm',
            collapsed && 'px-2 py-3',
          )}
        >
          <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
            <div className="bg-gold flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-black shadow-[0_12px_24px_rgba(212,160,23,0.22)]">
              <Radio size={16} className="font-bold" />
            </div>
            {!collapsed ? (
              <div className="min-w-0">
                <div className="text-textPrimary text-lg font-bold tracking-tight">
                  JX<span className="text-gold">bidding</span>
                </div>
                <p className="text-textSecondary text-[11px] uppercase tracking-[0.24em]">
                  Command Center
                </p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <nav
        className="sidebar-scrollbar flex-1 space-y-5 overflow-y-auto overflow-x-hidden pr-2"
        aria-label="Primary navigation"
      >
        {orderedGroups.map(({ key, label, routes }) => (
          <div key={key} className={cn('space-y-1.5', !collapsed && 'pb-1')}>
            {!collapsed ? (
              <button
                type="button"
                className="hover:bg-card flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors"
                onClick={() => setOpenGroups((current) => ({ ...current, [key]: !current[key] }))}
                aria-expanded={openGroups[key] !== false}
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase tracking-[0.24em]',
                      openGroups[key] === false ? 'text-textMuted' : 'text-textSecondary',
                    )}
                  >
                    {label}
                  </span>
                  <span className="bg-border h-px flex-1" />
                </span>
                <span className="flex items-center gap-2">
                  <span className="border-border bg-card text-textSecondary rounded-full border px-2 py-0.5 text-[9px] tracking-[0.2em]">
                    {routes.length}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      'text-textSecondary transition-transform duration-200',
                      openGroups[key] === false && '-rotate-90',
                    )}
                  />
                </span>
              </button>
            ) : (
              <div className="bg-border mx-auto my-3 h-px w-8" />
            )}
            {collapsed || openGroups[key] !== false ? (
              <div className={cn('space-y-1.5', !collapsed && 'pl-1')}>
                {routes.map((route) => (
                  <Fragment key={route.path}>
                    <NavItem
                      route={route}
                      pathname={pathname}
                      collapsed={collapsed}
                      onLinkClick={onLinkClick}
                    />
                  </Fragment>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </nav>
    </>
  );
}

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebar } = useUiStore();
  const userRole = useAuthStore((state) => state.user?.role);

  return (
    <>
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/20 backdrop-blur-sm transition-opacity duration-200 md:hidden print:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        aria-hidden={!mobileOpen}
        onClick={onMobileClose}
      />

      <aside
        className={cn(
          'border-border bg-background fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r p-4 shadow-[18px_0_60px_rgba(15,23,42,0.16)] transition-transform duration-300 md:hidden print:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-hidden={!mobileOpen}
      >
        <div className="border-border bg-card mb-4 flex items-center justify-between rounded-2xl border p-3 shadow-sm">
          <div className="text-textPrimary flex items-center gap-3 text-lg font-bold tracking-tight">
            <div className="bg-gold flex h-10 w-10 items-center justify-center rounded-xl text-black shadow-[0_12px_24px_rgba(212,160,23,0.22)]">
              <Radio size={16} className="font-bold" />
            </div>
            <div>
              JX<span className="text-gold">bidding</span>
              <p className="text-textSecondary text-[11px] font-medium uppercase tracking-[0.24em]">
                Command Center
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="text-textSecondary hover:bg-background hover:text-textPrimary h-9 w-9 rounded-xl p-0"
            onClick={onMobileClose}
            title="Close navigation"
          >
            <X size={18} />
          </Button>
        </div>

        <SidebarContent
          pathname={pathname}
          collapsed={false}
          userRole={userRole}
          onLinkClick={onMobileClose}
          showBranding={false}
          mobile={true}
        />
      </aside>

      <aside
        className={cn(
          'border-border bg-background sticky top-0 hidden h-screen shrink-0 border-r p-4 shadow-[12px_0_30px_rgba(15,23,42,0.06)] transition-all duration-300 md:flex md:flex-col print:hidden',
          sidebarCollapsed ? 'w-[92px]' : 'w-[278px]',
        )}
      >
        <div
          className={cn(
            'border-border bg-card mb-5 flex items-center justify-between rounded-2xl border p-3 shadow-sm',
            sidebarCollapsed && 'justify-center px-2',
          )}
        >
          <div
            className={cn('text-textPrimary flex items-center gap-3', sidebarCollapsed && 'hidden')}
          >
            <div className="bg-gold flex h-10 w-10 items-center justify-center rounded-xl text-black shadow-[0_12px_24px_rgba(212,160,23,0.22)]">
              <Radio size={16} className="font-bold" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">
                JX<span className="text-gold">bidding</span>
              </div>
              <p className="text-textSecondary text-[11px] uppercase tracking-[0.24em]">
                Command Center
              </p>
            </div>
          </div>
          {sidebarCollapsed ? (
            <div className="bg-gold flex h-10 w-10 items-center justify-center rounded-xl text-black shadow-[0_12px_24px_rgba(212,160,23,0.22)]">
              <Radio size={16} className="font-bold" />
            </div>
          ) : null}
          <Button
            variant="ghost"
            className={cn(
              'text-textSecondary hover:bg-background hover:text-textPrimary h-9 w-9 rounded-xl p-0',
              sidebarCollapsed && 'pointer-events-none absolute opacity-0',
            )}
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </Button>
        </div>

        {sidebarCollapsed ? (
          <Button
            variant="ghost"
            className="hover:bg-cardAlt border-border bg-background text-textSecondary hover:text-textPrimary mb-4 h-10 w-full rounded-xl border p-0"
            onClick={toggleSidebar}
            title="Expand sidebar"
          >
            <ChevronRight size={18} />
          </Button>
        ) : null}

        <SidebarContent
          pathname={pathname}
          collapsed={sidebarCollapsed}
          userRole={userRole}
          showBranding={false}
        />
      </aside>
    </>
  );
}
