"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  CheckCircle2,
  TrendingUp,
  Activity,
  Search,
  MonitorSmartphone,
} from "lucide-react";
import { MagneticButton } from "../ui/MagneticButton";

interface HeroSectionProps {
  onOpenEcosystem?: () => void;
}

const WINS_LIST = [
  {
    lot: "2024 PORSCHE 911 GT3 RS",
    amount: "$184,500",
    auction: "Copart Dallas East",
    saved: "$22,400",
  },
  {
    lot: "2025 BMW M4 COMPETITION",
    amount: "$68,200",
    auction: "IAAI Atlanta South",
    saved: "$11,800",
  },
  {
    lot: "2023 MERCEDES-AMG G63",
    amount: "$142,000",
    auction: "Manheim Pennsylvania",
    saved: "$19,500",
  },
  {
    lot: "2024 AUDI RS6 AVANT",
    amount: "$94,000",
    auction: "Copart Chicago North",
    saved: "$14,200",
  },
];

export function HeroSection({ onOpenEcosystem }: HeroSectionProps) {
  const [liveBidCount, setLiveBidCount] = useState(148209);
  const [winIndex, setWinIndex] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const interval = setInterval(() => {
      setLiveBidCount((prev) => prev + Math.floor(Math.random() * 3) + 1);
    }, 3200);

    const winInterval = setInterval(() => {
      setWinIndex((prev) => (prev + 1) % WINS_LIST.length);
    }, 5000);

    return () => {
      clearInterval(interval);
      clearInterval(winInterval);
    };
  }, []);

  const activeWinNotification = WINS_LIST[winIndex];

  return (
    <section
      id="hero"
      className="bg-grid-pattern relative flex min-h-[calc(100vh-80px)] w-full items-center overflow-hidden py-10 sm:py-14"
    >
      {/* Subtle ambient depth accents */}
      <div
        aria-hidden="true"
        className="animate-pulse-glow pointer-events-none absolute left-10 top-1/4 h-80 w-80 rounded-full bg-blue-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="animate-pulse-glow pointer-events-none absolute right-10 top-1/3 h-96 w-96 rounded-full bg-amber-400/15 blur-3xl"
      />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Copy & Primary Actions */}
          <div className="flex flex-col items-start space-y-6 lg:col-span-7">
            <h1 className="font-grotesk text-balance text-4xl font-bold leading-[1.06] tracking-[-0.03em] text-textPrimary sm:text-5xl lg:text-6xl">
              Win More Auction Vehicles. Spend Less Time on the Desk.
            </h1>

            <p className="font-jakarta max-w-2xl text-base leading-relaxed text-textSecondary sm:text-lg">
              <span translate="no" className="font-semibold text-textPrimary">
                Bidnix
              </span>{" "}
              unifies Copart lot discovery, landed-cost math, broker approvals,
              and automated live bidding across web, desktop, and mobile.
            </p>

            {/* CTA Group */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <MagneticButton
                href="/login"
                variant="primary"
                className="text-sm sm:text-base"
              >
                <span>Launch Console</span>
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </MagneticButton>

              <MagneticButton
                href="/vehicle-search"
                variant="outline"
                className="text-sm sm:text-base"
              >
                <Search aria-hidden="true" className="h-4 w-4 text-goldText" />
                <span>Search Public Inventory</span>
              </MagneticButton>

              <button
                type="button"
                onClick={onOpenEcosystem}
                className="font-grotesk inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-goldText transition-colors hover:bg-card hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary"
              >
                <MonitorSmartphone aria-hidden="true" className="h-4 w-4" />
                <span>Desktop &amp; Mobile Apps</span>
              </button>
            </div>

            {/* Live Real-Time Bidding Activity Strip */}
            <div className="glass-panel-light mt-2 flex w-full flex-col justify-between gap-4 rounded-2xl border border-border p-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 text-amber-800">
                  <TrendingUp aria-hidden="true" className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-jakarta text-xs font-semibold text-textSecondary">
                    Automated Bids Executed
                  </div>
                  <div className="font-grotesk tabular-nums text-2xl font-bold tracking-tight text-textPrimary">
                    {liveBidCount.toLocaleString("en-US")}{" "}
                    <span className="text-xs font-semibold text-goldText">
                      +14 today
                    </span>
                  </div>
                </div>
              </div>

              {/* Sample Win Activity */}
              <div className="hidden min-w-[215px] flex-col items-end border-l border-border pl-4 sm:flex">
                <div className="font-jakarta flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Sample Live Win</span>
                </div>
                <div className="font-grotesk text-xs font-bold text-textPrimary">
                  {activeWinNotification.lot}
                </div>
                <div className="font-jakarta tabular-nums text-xs text-textSecondary">
                  Saved{" "}
                  <span className="font-semibold text-goldText">
                    {activeWinNotification.saved}
                  </span>{" "}
                  at {activeWinNotification.auction}
                </div>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid w-full grid-cols-3 gap-6 border-t border-border pt-4">
              <div>
                <div className="font-grotesk tabular-nums text-2xl font-bold text-textPrimary">
                  &lt; 8 ms
                </div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Bidding Latency
                </div>
              </div>
              <div>
                <div className="font-grotesk tabular-nums text-2xl font-bold text-goldText">
                  100%
                </div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Policy Compliance
                </div>
              </div>
              <div>
                <div className="font-grotesk text-2xl font-bold text-textPrimary">
                  AES-256
                </div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Credential Vault
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Auction Execution Preview */}
          <div className="relative flex items-center justify-center lg:col-span-5">
            <div
              aria-hidden="true"
              className="absolute inset-0 -z-10 rounded-3xl bg-gradient-to-tr from-gold/15 via-gold/5 to-transparent blur-2xl"
            />

            <div className="glass-panel-light w-full space-y-5 rounded-2xl border border-border p-6 shadow-card sm:p-7">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-goldText">
                    <Activity aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-grotesk text-base font-bold text-textPrimary">
                      Live Bid Engine
                    </div>
                    <div className="font-jakarta text-xs text-textSecondary">
                      Copart Dallas East • Illustrative Lane
                    </div>
                  </div>
                </div>
                <span className="font-jakarta flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-emerald-600"
                  />{" "}
                  Live
                </span>
              </div>

              <div className="rounded-xl bg-textPrimary p-5 font-mono text-slate-100 shadow-inner">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3 text-xs">
                  <span className="text-slate-300">LOT #491028</span>
                  <span className="font-semibold text-emerald-300">
                    EXECUTING
                  </span>
                </div>
                <div className="pt-5">
                  <div className="font-grotesk text-xl font-bold text-white">
                    2024 Ford F-150 Raptor
                  </div>
                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <div className="text-xs text-slate-300">Current bid</div>
                      <div className="font-grotesk tabular-nums text-3xl font-bold text-amber-300">
                        $42,100
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-300">
                        Max bid guardrail
                      </div>
                      <div className="tabular-nums text-lg font-bold text-white">
                        $46,500
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="glass-panel-amber flex items-center gap-2.5 rounded-xl px-3.5 py-3">
                  <Zap
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-amber-800"
                  />
                  <div>
                    <div className="font-jakarta text-[11px] font-semibold text-amber-900">
                      Auto-Sniper
                    </div>
                    <div className="font-grotesk text-xs font-bold text-textPrimary">
                      Active Execution
                    </div>
                  </div>
                </div>
                <div className="glass-panel-blue flex items-center gap-2.5 rounded-xl px-3.5 py-3">
                  <ShieldCheck
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-blue-800"
                  />
                  <div>
                    <div className="font-jakarta text-[11px] font-semibold text-blue-900">
                      Auction Shield
                    </div>
                    <div className="font-grotesk text-xs font-bold text-textPrimary">
                      Session Secured
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
