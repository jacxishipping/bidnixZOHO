"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Bell, LogOut, Menu, Search, UserCircle2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useGet } from "@/hooks/useApi";
import { hasRouteAccess } from "@/lib/role-access";
import { useAuthStore } from "@/store/auth-store";
import type { NotificationEvent, PaginatedResponse } from "@/shared/types";

type SearchCategory = {
  label: string;
  path: string;
};

const SEARCH_CATEGORIES: SearchCategory[] = [
  { label: "Vehicles", path: "/vehicles" },
  { label: "My Vehicles", path: "/my-vehicles" },
  { label: "Users", path: "/customers" },
  { label: "Dealers", path: "/dealers" },
  { label: "Bids", path: "/bids" },
  { label: "My Bids", path: "/my-bids" },
];

type TopHeaderProps = {
  onMenuClick?: () => void;
};

export function TopHeader({ onMenuClick }: TopHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const { data: unreadNotifications } = useGet<
    PaginatedResponse<NotificationEvent>
  >(user ? "/notifications?limit=1&offset=0&unreadOnly=true" : null);
  const unreadCount = unreadNotifications?.total ?? 0;

  const [searchQuery, setSearchQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const visibleCategories = SEARCH_CATEGORIES.filter((cat) =>
    hasRouteAccess(user?.role, cat.path),
  );
  const showDropdown =
    dropdownOpen &&
    searchQuery.trim().length > 0 &&
    visibleCategories.length > 0;

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((i) => Math.min(i + 1, visibleCategories.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target =
        focusedIndex >= 0
          ? visibleCategories[focusedIndex]
          : visibleCategories[0];
      if (target) {
        router.push(
          `${target.path}?search=${encodeURIComponent(searchQuery.trim())}`,
        );
        setDropdownOpen(false);
        setSearchQuery("");
      }
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 backdrop-blur-sm md:px-6 print:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Button
          id="mobile-nav-trigger"
          variant="ghost"
          size="icon"
          className="shrink-0 md:hidden"
          aria-label="Open navigation menu"
          onClick={onMenuClick}
        >
          <Menu size={16} strokeWidth={1.5} />
        </Button>

        <div ref={containerRef} className="relative w-full max-w-md">
          <Search
            size={15}
            strokeWidth={1.5}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-textMuted"
          />
          <Input
            id="global-search"
            ref={inputRef}
            aria-label="Search workspace"
            placeholder="Search"
            className="h-9 bg-background pl-9 pr-10 text-sm focus-visible:bg-card"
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
          {!searchQuery ? (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] leading-none text-textMuted sm:inline-block"
            >
              /
            </kbd>
          ) : null}

          {showDropdown ? (
            <div
              className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-border bg-card shadow-elevated"
              role="listbox"
              aria-label="Search suggestions"
            >
              {visibleCategories.map((cat, index) => (
                <button
                  key={cat.path}
                  type="button"
                  role="option"
                  aria-selected={focusedIndex === index}
                  className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors duration-150 ${
                    focusedIndex === index
                      ? "bg-surfaceRaised text-textPrimary"
                      : "text-textSecondary hover:bg-surfaceRaised/60 hover:text-textPrimary"
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    router.push(
                      `${cat.path}?search=${encodeURIComponent(searchQuery.trim())}`,
                    );
                    setDropdownOpen(false);
                    setSearchQuery("");
                  }}
                >
                  <Search
                    size={14}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="shrink-0 text-textMuted"
                  />
                  <span className="truncate">
                    {cat.label}:{" "}
                    <span className="font-medium text-goldText">
                      {searchQuery.trim()}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Link
          href="/notifications"
          aria-label={
            unreadCount > 0 ? `Alerts, ${unreadCount} unread` : "Alerts"
          }
          title="Alerts"
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-textSecondary transition-colors duration-150 hover:bg-surfaceRaised hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25"
        >
          <Bell size={16} strokeWidth={1.5} aria-hidden="true" />
          {unreadCount > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded bg-textPrimary px-1 font-mono text-[10px] font-medium tabular-nums text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Link>

        <Link
          href="/profile"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-normal text-textPrimary transition-colors duration-150 hover:bg-surfaceRaised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25"
        >
          <UserCircle2
            size={16}
            strokeWidth={1.5}
            aria-hidden="true"
            className="text-textMuted"
          />
          <span className="hidden max-w-[140px] truncate sm:inline">
            {user?.name ?? user?.email ?? "Account"}
          </span>
        </Link>

        <Button
          onClick={logout}
          variant="ghost"
          size="icon"
          aria-label="Log out"
          title="Log out"
        >
          <LogOut size={16} strokeWidth={1.5} />
        </Button>
      </div>
    </header>
  );
}
