'use client';

import Link from 'next/link';
import { Bell, Menu, Search, UserCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import type { NotificationEvent, PaginatedResponse } from '@/shared/types';

type TopHeaderProps = {
  onMenuClick?: () => void;
};

export function TopHeader({ onMenuClick }: TopHeaderProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const { data: unreadNotifications } = useGet<PaginatedResponse<NotificationEvent>>(
    user ? '/notifications?limit=1&offset=0&unreadOnly=true' : null,
  );
  const unreadCount = unreadNotifications?.total ?? 0;

  return (
    <header className="flex flex-col gap-3 border-b border-border bg-card p-4 md:flex-row md:items-center md:justify-between md:px-6">
      <div className="flex items-center gap-3">
        <Button
          id="mobile-nav-trigger"
          variant="ghost"
          className="h-10 w-10 shrink-0 p-0 md:hidden"
          aria-label="Open navigation menu"
          onClick={onMenuClick}
        >
          <Menu size={18} />
        </Button>
        <div className="relative w-full max-w-md flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-textSecondary" />
          <Input placeholder="Search users, invoices, metrics..." className="pl-9" />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/notifications" className="relative inline-flex">
          <Button variant="ghost" className="h-10 w-10 p-0" aria-label="Notifications">
            <Bell size={18} />
          </Button>
          {unreadCount > 0 ? (
            <Badge tone="warning" className="absolute -right-1 -top-1 min-w-5 justify-center px-1.5 py-0 text-[10px]">
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          ) : null}
        </Link>
        <Link href="/profile" className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-textPrimary transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          <UserCircle2 size={18} />
          <span className="hidden sm:inline">{user?.name ?? user?.email ?? 'User'}</span>
        </Link>
        <Button onClick={logout} variant="ghost">
          Logout
        </Button>
      </div>
    </header>
  );
}
