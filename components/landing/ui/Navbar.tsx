"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Gavel, ArrowRight, Search } from "lucide-react";
import { MagneticButton } from "./MagneticButton";

export type ActiveTab = "overview" | "workflow" | "ecosystem" | "security";

interface NavbarProps {
  activeTab?: ActiveTab;
  onTabChange?: (tab: ActiveTab) => void;
}

const NAV_TABS: { id: ActiveTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "workflow", label: "Workflow" },
  { id: "ecosystem", label: "Apps" },
  { id: "security", label: "Security & Policy" },
];

export function Navbar({
  activeTab = "overview",
  onTabChange = () => {},
}: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 16);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`fixed left-0 right-0 top-0 z-40 transition-[background-color,border-color,padding,box-shadow] duration-200 ${
        scrolled
          ? "border-b border-border bg-card/90 py-3 shadow-sm backdrop-blur-xl"
          : "border-b border-border/60 bg-background/85 py-3.5 backdrop-blur-md"
      }`}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand Logo */}
        <Link
          href="/"
          onClick={() => onTabChange("overview")}
          className="group flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary focus-visible:ring-offset-2"
        >
          <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-textPrimary via-textSecondary to-gold p-0.5 shadow-sm transition-transform group-hover:scale-105">
            <div className="flex h-full w-full items-center justify-center rounded-[10px] bg-card">
              <Gavel
                aria-hidden="true"
                className="h-5 w-5 text-textPrimary transition-transform group-hover:rotate-12"
              />
            </div>
          </div>
          <div className="flex flex-col">
            <span
              translate="no"
              className="font-grotesk flex items-center gap-2 text-xl font-bold tracking-tight text-textPrimary"
            >
              Bidnix
            </span>
            <span className="font-jakarta hidden text-[11px] font-medium text-textSecondary sm:inline-block">
              USA Auto Auction Desk
            </span>
          </div>
        </Link>

        {/* Center Section Tabs */}
        <nav aria-label="Platform sections" className="hidden md:block">
          <div
            role="tablist"
            aria-label="Platform overview sections"
            className="flex items-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-sm"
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
                  onClick={() => onTabChange(item.id)}
                  className={`font-grotesk rounded-full px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary ${
                    isSelected
                      ? "bg-textPrimary text-white shadow-sm"
                      : "text-textSecondary hover:bg-background hover:text-textPrimary"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5">
          {/* Live Engine Status Indicator */}
          <div className="font-jakarta hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 xl:flex">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-emerald-600"
            />
            <span>Proxy Grid: Online</span>
          </div>

          <Link
            href="/vehicle-search"
            className="font-grotesk hidden items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-textPrimary shadow-sm transition-colors hover:border-textPrimary/30 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary sm:inline-flex"
          >
            <Search aria-hidden="true" className="h-3.5 w-3.5 text-goldText" />
            <span>Vehicle Search</span>
          </Link>

          <MagneticButton href="/login" variant="amber">
            <span>Launch Console</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </MagneticButton>
        </div>
      </div>

      {/* Compact Mobile Section Switcher */}
      <div className="mx-auto mt-2.5 flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 pb-0.5 md:hidden">
        {NAV_TABS.map((item) => {
          const isSelected = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onTabChange(item.id)}
              className={`font-grotesk shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary ${
                isSelected
                  ? "bg-textPrimary text-white"
                  : "border border-border bg-card text-textSecondary hover:text-textPrimary"
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <Link
          href="/vehicle-search"
          className="font-grotesk inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-textPrimary"
        >
          <Search aria-hidden="true" className="h-3 w-3 text-goldText" />
          <span>Search</span>
        </Link>
      </div>
    </header>
  );
}
