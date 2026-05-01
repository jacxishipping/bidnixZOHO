'use client';

import Link from 'next/link';
import { Fragment, useEffect, useMemo, useState, type ComponentType } from 'react';
import { usePathname } from 'next/navigation';
import { Activity, BarChart3, Bell, CarFront, ChevronDown, ChevronLeft, ChevronRight, CreditCard, FileText, Gavel, Heart, Key, LayoutDashboard, Radio, Settings, ShieldCheck, Store, UserRound, Users, X } from 'lucide-react';
import { getSidebarRoutesForRole, NAV_GROUP_LABELS, type AppRoute, type AppRouteIcon, type NavGroup } from '@/lib/app-routes';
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
  liveLanes: Radio,
  notifications: Bell,
  operations: ShieldCheck,
  payments: CreditCard,
  profile: UserRound,
  purchases: CarFront,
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

function NavItem({ route, pathname, collapsed, onLinkClick }: { route: AppRoute; pathname: string; collapsed: boolean; onLinkClick?: () => void }) {
  const Icon = route.navIcon ? iconMap[route.navIcon] : LayoutDashboard;
  const href = route.path;
  const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);

  return (
    <Link
      href={href}
      title={collapsed ? route.label : undefined}
      onClick={onLinkClick}
      className={cn(
        'group relative flex w-full items-center overflow-hidden rounded-md px-3 py-2.5 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold',
        isActive
          ? 'bg-gold/15 text-gold shadow-sm'
          : 'text-textSecondary hover:bg-white/5 hover:text-gray-100',
        collapsed ? 'justify-center' : 'gap-3'
      )}
    >
      {isActive ? (
        <div className="absolute left-0 top-1/2 h-1/2 w-1 -translate-y-1/2 rounded-r-md bg-gold shadow-[0_0_8px_rgba(255,215,0,0.8)]" />
      ) : null}
      <Icon size={18} className={cn('shrink-0 transition-transform duration-200', isActive && 'scale-110')} />
      <span className={cn(collapsed && 'hidden', 'truncate')}>{route.label}</span>
    </Link>
  );
}

function SidebarContent({ pathname, collapsed, userRole, onLinkClick, showBranding = true, mobile = false }: SidebarContentProps) {
  const allItems = getSidebarRoutesForRole(userRole as Parameters<typeof getSidebarRoutesForRole>[0]);
  const groupOrder: NavGroup[] = ['monitoring', 'transactions', 'users', 'accounts', 'personal', 'admin'];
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

        const hasActiveRoute = group.routes.some((route) => (route.path === '/' ? pathname === '/' : pathname.startsWith(route.path)));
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
          <div className="mb-8 flex items-center justify-between px-2">
            <div className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
              <div className="flex h-6 w-6 items-center justify-center rounded bg-gold text-black">
                <Radio size={14} className="font-bold" />
              </div>
              JX<span className="text-gold">bidding</span>
            </div>
          </div>
        ) : null}

        <nav className="sidebar-scrollbar flex-1 space-y-1 overflow-y-auto pr-1" aria-label="Primary navigation">
          {priorityItems.length > 0 ? (
            <>
              <div className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-textSecondary">Quick Access</div>
              {priorityItems.map((route) => (
                <Fragment key={route.path}>
                  <NavItem route={route} pathname={pathname} collapsed={false} onLinkClick={onLinkClick} />
                </Fragment>
              ))}
              {otherItems.length > 0 ? <div className="my-2 border-t border-border" /> : null}
            </>
          ) : null}
          {otherItems.map((route) => (
            <Fragment key={route.path}>
              <NavItem route={route} pathname={pathname} collapsed={false} onLinkClick={onLinkClick} />
            </Fragment>
          ))}
        </nav>
      </>
    );
  }

  return (
    <>
      {showBranding ? (
        <div className="mb-8 flex items-center justify-between px-2">
          <div className={cn('flex items-center gap-2 text-lg font-bold tracking-tight text-white', collapsed && 'hidden')}>
            <div className="flex h-6 w-6 items-center justify-center rounded bg-gold text-black">
              <Radio size={14} className="font-bold" />
            </div>
            JX<span className="text-gold">bidding</span>
          </div>
        </div>
      ) : null}

      <nav className="sidebar-scrollbar flex-1 space-y-4 overflow-y-auto overflow-x-hidden pr-2" aria-label="Primary navigation">
        {orderedGroups.map(({ key, label, routes }) => (
          <div key={key} className="space-y-1 rounded-xl border border-white/6 bg-white/[0.02] p-1.5">
            {!collapsed ? (
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.24em] text-textSecondary transition-colors hover:bg-white/5 hover:text-white"
                onClick={() => setOpenGroups((current) => ({ ...current, [key]: !current[key] }))}
                aria-expanded={openGroups[key] !== false}
              >
                <span>{label}</span>
                <span className="flex items-center gap-2">
                  <span className="rounded-full border border-white/10 px-2 py-0.5 text-[9px] tracking-[0.2em] text-white/70">
                    {routes.length}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn('transition-transform duration-200', openGroups[key] === false && '-rotate-90')}
                  />
                </span>
              </button>
            ) : (
              <div className="my-1 border-t border-white/10" />
            )}
            {collapsed || openGroups[key] !== false ? (
              <div className="space-y-1 px-1 pb-1">
                {routes.map((route) => (
                  <Fragment key={route.path}>
                    <NavItem route={route} pathname={pathname} collapsed={collapsed} onLinkClick={onLinkClick} />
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
          'fixed inset-0 z-40 bg-black/60 transition-opacity duration-200 md:hidden',
          mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        aria-hidden={!mobileOpen}
        onClick={onMobileClose}
      />

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-border bg-[#0d0d0d] p-4 shadow-xl transition-transform duration-300 md:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-hidden={!mobileOpen}
      >
        <div className="mb-4 flex items-center justify-between px-2">
          <div className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
            <div className="flex h-6 w-6 items-center justify-center rounded bg-gold text-black">
              <Radio size={14} className="font-bold" />
            </div>
            JX<span className="text-gold">bidding</span>
          </div>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0 text-textSecondary hover:bg-white/10 hover:text-white"
            onClick={onMobileClose}
            title="Close navigation"
          >
            <X size={18} />
          </Button>
        </div>

        <SidebarContent pathname={pathname} collapsed={false} userRole={userRole} onLinkClick={onMobileClose} showBranding={false} mobile={true} />
      </aside>

      <aside
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 border-r border-border bg-[#0d0d0d] p-4 shadow-xl transition-all duration-300 md:flex md:flex-col',
          sidebarCollapsed ? 'w-[84px]' : 'w-[250px]'
        )}
      >
        <div className="mb-8 flex items-center justify-between px-2">
          <div className={cn('flex items-center gap-2 text-lg font-bold tracking-tight text-white', sidebarCollapsed && 'hidden')}>
            <div className="flex h-6 w-6 items-center justify-center rounded bg-gold text-black">
              <Radio size={14} className="font-bold" />
            </div>
            JX<span className="text-gold">bidding</span>
          </div>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0 text-textSecondary hover:bg-white/10 hover:text-white"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </Button>
        </div>

        <SidebarContent pathname={pathname} collapsed={sidebarCollapsed} userRole={userRole} showBranding={false} />
      </aside>
    </>
  );
}
