'use client';

import Link from 'next/link';
import type { ComponentType } from 'react';
import { usePathname } from 'next/navigation';
import { Activity, BarChart3, CarFront, ChevronLeft, ChevronRight, CreditCard, FileText, Gavel, Key, LayoutDashboard, Radio, Settings, Store, UserRound, Users, X } from 'lucide-react';
import { useUiStore } from '@/store/ui-store';
import { useAuthStore } from '@/store/auth-store';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AppRole } from '@/lib/role-access';

type NavItem = {
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>; 
  href: string;
  roles: AppRole[];
};

const navItems: NavItem[] = [
  { label: 'Overview', icon: LayoutDashboard, href: '/', roles: ['admin', 'dealer'] },
  { label: 'Profile', icon: UserRound, href: '/profile', roles: ['admin', 'dealer', 'broker', 'customer'] },
  { label: 'Dealers', icon: Store, href: '/dealers', roles: ['admin'] },
  { label: 'Analytics', icon: BarChart3, href: '/analytics', roles: ['admin'] },
  { label: 'Auction Accounts', icon: Key, href: '/auction-accounts', roles: ['dealer', 'broker'] },
  { label: 'Brokers', icon: Users, href: '/brokers', roles: ['dealer'] },
  { label: 'Customers', icon: Users, href: '/customers', roles: ['dealer', 'broker'] },
  { label: 'Vehicles', icon: CarFront, href: '/vehicles', roles: ['admin', 'dealer', 'broker'] },
  { label: 'Bids', icon: Gavel, href: '/bids', roles: ['admin', 'dealer', 'broker'] },
  { label: 'Live Lanes', icon: Radio, href: '/live-lanes', roles: ['dealer', 'broker'] },
  { label: 'Purchases', icon: CarFront, href: '/purchases', roles: ['admin', 'dealer'] },
  { label: 'Invoices', icon: FileText, href: '/invoices', roles: ['admin', 'dealer', 'broker'] },
  { label: 'Payments', icon: CreditCard, href: '/payments', roles: ['admin', 'dealer', 'broker'] },
  { label: 'Activity', icon: Activity, href: '/activity', roles: ['admin', 'dealer', 'broker'] },
  { label: 'Settings', icon: Settings, href: '/settings', roles: ['admin', 'dealer'] },
  
  // Customer specific views
  { label: 'My Desk', icon: LayoutDashboard, href: '/customer-desk', roles: ['customer'] },
  { label: 'My Bids', icon: Gavel, href: '/my-bids', roles: ['customer'] },
  { label: 'My Invoices', icon: FileText, href: '/my-purchases', roles: ['customer'] },
];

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
};

function SidebarContent({ pathname, collapsed, userRole, onLinkClick, showBranding = true }: SidebarContentProps) {
  const visibleNavItems = navItems.filter((item) => (userRole ? item.roles.includes(userRole as AppRole) : false));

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

      <div className={cn('mb-4 px-3 text-xs font-semibold uppercase tracking-wider text-textSecondary', collapsed && 'hidden')}>
        Control Center
      </div>

      <nav className="flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden pr-2 scrollbar-hide" aria-label="Primary navigation">
        {visibleNavItems.map(({ label, icon: Icon, href }) => {
          const isActive = href === '/' ? pathname === '/' : pathname.startsWith(href);

          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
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
              <span className={cn(collapsed && 'hidden', 'truncate')}>{label}</span>
            </Link>
          );
        })}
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
        <div className="mb-8 flex items-center justify-between px-2">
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

        <SidebarContent pathname={pathname} collapsed={false} userRole={userRole} onLinkClick={onMobileClose} showBranding={false} />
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
