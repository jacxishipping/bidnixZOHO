'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Bell, LogOut, Menu, Search, UserCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useGet } from '@/hooks/useApi';
import { hasRouteAccess } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import type { NotificationEvent, PaginatedResponse } from '@/shared/types';

type SearchCategory = {
  label: string;
  path: string;
};

const SEARCH_CATEGORIES: SearchCategory[] = [
  { label: 'Vehicles', path: '/vehicles' },
  { label: 'My Vehicles', path: '/my-vehicles' },
  { label: 'Users', path: '/customers' },
  { label: 'Dealers', path: '/dealers' },
  { label: 'Bids', path: '/bids' },
  { label: 'My Bids', path: '/my-bids' },
];

type TopHeaderProps = {
  onMenuClick?: () => void;
};

export function TopHeader({ onMenuClick }: TopHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const { data: unreadNotifications } = useGet<PaginatedResponse<NotificationEvent>>(
    user ? '/notifications?limit=1&offset=0&unreadOnly=true' : null,
  );
  const unreadCount = unreadNotifications?.total ?? 0;

  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const visibleCategories = SEARCH_CATEGORIES.filter((cat) => hasRouteAccess(user?.role, cat.path));
  const showDropdown =
    dropdownOpen && searchQuery.trim().length > 0 && visibleCategories.length > 0;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIndex((i) => Math.min(i + 1, visibleCategories.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = focusedIndex >= 0 ? visibleCategories[focusedIndex] : visibleCategories[0];
      if (target) {
        router.push(`${target.path}?search=${encodeURIComponent(searchQuery.trim())}`);
        setDropdownOpen(false);
        setSearchQuery('');
      }
    } else if (e.key === 'Escape') {
      setDropdownOpen(false);
    }
  };

  return (
    <header className="border-border bg-card/95 sticky top-0 z-30 flex flex-col gap-3 border-b p-4 backdrop-blur md:flex-row md:items-center md:justify-between md:px-6 print:hidden">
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
        <div ref={containerRef} className="relative w-full max-w-xl flex-1">
          <Search
            size={16}
            className="text-textSecondary pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          />
          <Input
            id="global-search"
            ref={inputRef}
            placeholder="Search vehicles, people, invoices, or bids"
            className="border-border/80 bg-background/70 focus:bg-card h-10 pl-9 shadow-sm"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setFocusedIndex(-1);
              setDropdownOpen(true);
            }}
            onFocus={() => {
              if (searchQuery.trim()) setDropdownOpen(true);
            }}
            onKeyDown={handleKeyDown}
            autoComplete="off"
          />
          {showDropdown ? (
            <div
              className="border-border bg-card shadow-card absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border"
              role="listbox"
              aria-label="Search suggestions"
            >
              {visibleCategories.map((cat, index) => (
                <button
                  key={cat.path}
                  type="button"
                  role="option"
                  aria-selected={focusedIndex === index}
                  className={`flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm transition-colors ${
                    focusedIndex === index
                      ? 'bg-background text-textPrimary'
                      : 'text-textSecondary hover:bg-background hover:text-textPrimary'
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    router.push(`${cat.path}?search=${encodeURIComponent(searchQuery.trim())}`);
                    setDropdownOpen(false);
                    setSearchQuery('');
                  }}
                >
                  <Search size={13} className="shrink-0 opacity-60" />
                  <span>
                    Search <span className="text-textPrimary font-medium">{cat.label}</span> for{' '}
                    <span className="text-gold font-medium">'{searchQuery.trim()}'</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/notifications" className="relative inline-flex">
          <Button variant="ghost" className="h-10 w-10 p-0" aria-label="Alerts" title="Alerts">
            <Bell size={18} />
          </Button>
          {unreadCount > 0 ? (
            <Badge
              tone="warning"
              className="absolute -right-1 -top-1 min-w-5 justify-center px-1.5 py-0 text-[10px]"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          ) : null}
        </Link>
        <Link
          href="/profile"
          className="border-border bg-card text-textPrimary hover:bg-background focus-visible:ring-gold inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2"
        >
          <UserCircle2 size={18} />
          <span className="hidden sm:inline">{user?.name ?? user?.email ?? 'User'}</span>
        </Link>
        <Button
          onClick={logout}
          variant="ghost"
          className="h-10 w-10 p-0"
          aria-label="Log out"
          title="Log out"
        >
          <LogOut size={17} />
        </Button>
      </div>
    </header>
  );
}
