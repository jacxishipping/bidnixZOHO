'use client';

import { Bell, Menu, Search, UserCircle2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/auth-store';

type TopHeaderProps = {
  onMenuClick?: () => void;
};

export function TopHeader({ onMenuClick }: TopHeaderProps) {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  return (
    <header className="flex flex-col gap-3 border-b border-border bg-card p-4 md:flex-row md:items-center md:justify-between md:px-6">
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          className="h-10 w-10 shrink-0 p-0 md:hidden"
          aria-label="Open navigation menu"
          onClick={onMenuClick}
        >
          <Menu size={18} />
        </Button>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-textSecondary" />
        <div className="relative w-full max-w-md flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-textSecondary" />
          <Input placeholder="Search users, invoices, metrics..." className="pl-9" />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" className="h-10 w-10 p-0" aria-label="Notifications">
          <Bell size={18} />
        </Button>
        <Button variant="outline" className="gap-2">
          <UserCircle2 size={18} />
          <span className="hidden sm:inline">{user?.name ?? user?.email ?? 'User'}</span>
        </Button>
        <Button onClick={logout} variant="ghost">
          Logout
        </Button>
      </div>
    </header>
  );
}
