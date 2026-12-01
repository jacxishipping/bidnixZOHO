"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
} from "react";
import { usePathname } from "next/navigation";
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
} from "lucide-react";
import {
  getSidebarRoutesForRole,
  NAV_GROUP_LABELS,
  type AppRoute,
  type AppRouteIcon,
  type NavGroup,
} from "@/lib/app-routes";
import { useUiStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const iconMap: Record<
  AppRouteIcon,
  ComponentType<{ size?: number; strokeWidth?: number; className?: string }>
> = {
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
  mobile?: boolean;
};

function BrandWordmark({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link
      href="/dashboard"
      className={cn(
        "flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30",
        collapsed && "justify-center",
      )}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-textPrimary text-white">
        <Gavel size={15} strokeWidth={1.5} aria-hidden="true" />
      </span>
      {!collapsed ? (
        <span
          translate="no"
          className="font-grotesk text-[16px] font-medium leading-none tracking-[-0.01em] text-textPrimary"
        >
          Bidnix
        </span>
      ) : null}
    </Link>
  );
}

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
  const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <Link
      href={href}
      title={collapsed ? route.label : undefined}
      onClick={onLinkClick}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "flex h-9 w-full items-center rounded-lg border text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25",
        isActive
          ? "border-border bg-surfaceRaised font-medium text-textPrimary"
          : "border-transparent bg-transparent font-normal text-textSecondary hover:bg-surfaceRaised/60 hover:text-textPrimary",
        collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
      )}
    >
      <span className="flex w-4 shrink-0 items-center justify-center">
        <Icon
          size={16}
          strokeWidth={1.5}
          className={cn(isActive ? "text-textPrimary" : "text-textMuted")}
        />
      </span>
      <span className={cn(collapsed && "hidden", "min-w-0 flex-1 truncate")}>
        {route.label}
      </span>
    </Link>
  );
}

function SidebarContent({
  pathname,
  collapsed,
  userRole,
  onLinkClick,
  mobile = false,
}: SidebarContentProps) {
  const allItems = getSidebarRoutesForRole(
    userRole as Parameters<typeof getSidebarRoutesForRole>[0],
  );
  const groupOrder: NavGroup[] = [
    "monitoring",
    "transactions",
    "users",
    "accounts",
    "personal",
    "admin",
  ];
  const orderedGroups = useMemo(() => {
    const grouped = new Map<NavGroup, AppRoute[]>();

    for (const route of allItems) {
      const group = route.navGroup ?? "other";
      if (!grouped.has(group)) grouped.set(group, []);
      grouped.get(group)!.push(route);
    }

    const groups: Array<{ key: NavGroup; label: string; routes: AppRoute[] }> =
      [];

    for (const groupKey of groupOrder) {
      const routes = grouped.get(groupKey);
      if (routes?.length) {
        groups.push({
          key: groupKey,
          label: NAV_GROUP_LABELS[groupKey],
          routes,
        });
      }
    }

    const otherRoutes = grouped.get("other");
    if (otherRoutes?.length) {
      groups.push({ key: "other", label: "Other", routes: otherRoutes });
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
          route.path === "/"
            ? pathname === "/"
            : pathname.startsWith(route.path),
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
    const priorityItems = allItems.filter((r) => r.mobilePriority);
    const otherItems = allItems.filter((r) => !r.mobilePriority);

    return (
      <nav
        className="sidebar-scrollbar flex-1 space-y-0.5 overflow-y-auto pr-1"
        aria-label="Primary navigation"
      >
        {priorityItems.length > 0 ? (
          <>
            <p className="mb-2 mt-2 px-2.5 text-xs font-normal text-textMuted">
              Quick access
            </p>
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
            {otherItems.length > 0 ? (
              <div className="my-4 border-t border-border" />
            ) : null}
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
    );
  }

  return (
    <nav
      className="sidebar-scrollbar flex-1 overflow-y-auto overflow-x-hidden pr-1"
      aria-label="Primary navigation"
    >
      {orderedGroups.map(({ key, label, routes }, groupIdx) => {
        const isOpen = openGroups[key] !== false;
        return (
          <div
            key={key}
            className={cn(groupIdx > 0 && (collapsed ? "mt-3" : "mt-6"))}
          >
            {!collapsed ? (
              <button
                type="button"
                className="mb-1.5 flex w-full items-center justify-between rounded-md px-2.5 py-1 text-left transition-colors duration-150 hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25"
                onClick={() =>
                  setOpenGroups((current) => ({ ...current, [key]: !isOpen }))
                }
                aria-expanded={isOpen}
              >
                <span className="text-xs font-normal text-textMuted">
                  {label}
                </span>
                <span className="flex items-center gap-1.5 text-textMuted">
                  <span className="font-mono text-[11px] tabular-nums">
                    {routes.length}
                  </span>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className={cn(
                      "transition-transform duration-150",
                      !isOpen && "-rotate-90",
                    )}
                  />
                </span>
              </button>
            ) : groupIdx > 0 ? (
              <div className="mx-auto my-2 h-px w-6 bg-border" />
            ) : null}

            {collapsed || isOpen ? (
              <div className="space-y-0.5">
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
        );
      })}
    </nav>
  );
}

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebar } = useUiStore();
  const userRole = useAuthStore((state) => state.user?.role);

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/20 transition-opacity duration-150 md:hidden print:hidden",
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        aria-hidden={!mobileOpen}
        onClick={onMobileClose}
      />

      {/* Mobile Drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[256px] flex-col border-r border-border bg-card p-4 shadow-elevated transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:hidden print:hidden",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
        aria-hidden={!mobileOpen}
      >
        <div className="mb-4 flex h-10 items-center justify-between px-1">
          <BrandWordmark />
          <Button
            variant="ghost"
            size="icon"
            onClick={onMobileClose}
            aria-label="Close navigation"
            title="Close navigation"
          >
            <X size={16} strokeWidth={1.5} />
          </Button>
        </div>

        <SidebarContent
          pathname={pathname}
          collapsed={false}
          userRole={userRole}
          onLinkClick={onMobileClose}
          mobile={true}
        />
      </aside>

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 border-r border-border bg-card px-3 py-4 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex md:flex-col print:hidden",
          sidebarCollapsed ? "w-[68px]" : "w-[256px]",
        )}
      >
        <div
          className={cn(
            "mb-5 flex h-9 items-center",
            sidebarCollapsed ? "justify-center" : "justify-between px-1.5",
          )}
        >
          <BrandWordmark collapsed={sidebarCollapsed} />
          {!sidebarCollapsed ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-textMuted hover:text-textPrimary"
              onClick={toggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <ChevronLeft size={16} strokeWidth={1.5} />
            </Button>
          ) : null}
        </div>

        {sidebarCollapsed ? (
          <Button
            variant="ghost"
            size="icon"
            className="mx-auto mb-3 h-8 w-8 text-textMuted hover:text-textPrimary"
            onClick={toggleSidebar}
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <ChevronRight size={16} strokeWidth={1.5} />
          </Button>
        ) : null}

        <SidebarContent
          pathname={pathname}
          collapsed={sidebarCollapsed}
          userRole={userRole}
        />
      </aside>
    </>
  );
}
