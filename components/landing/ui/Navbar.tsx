"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Gavel, Menu, X } from "lucide-react";

export type ActiveTab = "overview" | "workflow" | "ecosystem" | "security";

interface NavbarProps {
  activeTab?: ActiveTab;
  onTabChange?: (tab: ActiveTab) => void;
}

const NAV_TABS: { id: ActiveTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "workflow", label: "Workflow" },
  { id: "ecosystem", label: "Apps" },
  { id: "security", label: "Security" },
];

export function Navbar({
  activeTab = "overview",
  onTabChange = () => {},
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const selectTab = (tab: ActiveTab) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Left: Flat brand mark + wordmark + quiet navigation links */}
        <div className="flex items-center gap-8">
          <Link
            href="/"
            onClick={() => selectTab("overview")}
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-textPrimary text-white">
              <Gavel aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            </span>
            <span
              translate="no"
              className="font-grotesk text-[17px] font-medium leading-none tracking-[-0.01em] text-textPrimary"
            >
              Bidnix
            </span>
          </Link>

          <nav aria-label="Primary sections" className="hidden md:block">
            <div
              role="tablist"
              aria-label="Platform sections"
              className="flex items-center gap-1"
            >
              {NAV_TABS.map((item) => {
                const isSelected = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    id={`tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`panel-${item.id}`}
                    onClick={() => selectTab(item.id)}
                    className={`h-8 rounded-md px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 ${
                      isSelected
                        ? "bg-surfaceRaised font-medium text-textPrimary"
                        : "font-normal text-textSecondary hover:text-textPrimary"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <Link
                href="/vehicle-search"
                className="inline-flex h-8 items-center rounded-md px-3 text-sm font-normal text-textSecondary transition-colors duration-150 hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
              >
                Inventory
              </Link>
            </div>
          </nav>
        </div>

        {/* Right: Quiet Sign in text link + single primary console button */}
        <div className="hidden items-center gap-4 md:flex">
          <Link
            href="/login"
            className="text-sm font-normal text-textSecondary transition-colors duration-150 hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
          >
            Sign in
          </Link>
          <Link
            href="/login"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-textPrimary px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-textPrimary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 focus-visible:ring-offset-1"
          >
            Launch console
          </Link>
        </div>

        {/* Mobile Menu Trigger */}
        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          aria-label={
            mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"
          }
          onClick={() => setMobileMenuOpen((open) => !open)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-textPrimary md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
        >
          {mobileMenuOpen ? (
            <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          ) : (
            <Menu aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen ? (
        <div className="border-t border-border bg-card px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {NAV_TABS.map((item) => {
              const isSelected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectTab(item.id)}
                  className={`flex h-9 items-center rounded-md px-3 text-left text-sm ${
                    isSelected
                      ? "bg-surfaceRaised font-medium text-textPrimary"
                      : "text-textSecondary hover:text-textPrimary"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <Link
              href="/vehicle-search"
              onClick={() => setMobileMenuOpen(false)}
              className="flex h-9 items-center rounded-md px-3 text-sm text-textSecondary hover:text-textPrimary"
            >
              Inventory
            </Link>
            <div className="mt-2 flex items-center gap-2 border-t border-border pt-3">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-9 flex-1 items-center justify-center rounded-lg border border-border bg-card text-sm font-medium text-textPrimary"
              >
                Sign in
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-textPrimary text-sm font-medium text-white"
              >
                Launch console
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
