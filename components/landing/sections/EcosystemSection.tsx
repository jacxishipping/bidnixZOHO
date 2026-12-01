"use client";

import React, { useState } from "react";
import {
  Monitor,
  Smartphone,
  RefreshCw,
  Bell,
  Zap,
  CheckCircle2,
  ArrowUpRight,
} from "lucide-react";
import { MagneticButton } from "../ui/MagneticButton";

export function EcosystemSection() {
  const [activeTab, setActiveTab] = useState<"desktop" | "mobile">("desktop");

  return (
    <section
      id="ecosystem"
      className="bg-grid-pattern relative overflow-hidden py-16 md:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/4 top-1/2 h-[400px] w-[400px] rounded-full bg-gold/10 blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mx-auto mb-10 max-w-3xl space-y-3 text-center">
          <h2 className="font-grotesk text-balance text-3xl font-bold tracking-tight text-textPrimary sm:text-5xl">
            Bid From Desktop. Manage On Mobile.
          </h2>
          <p className="font-jakarta text-base text-textSecondary sm:text-lg">
            Monitor multiple auction lanes on your workstation, or receive
            instant outbid push alerts and approve bids on your phone.
          </p>
        </div>

        {/* Tab Toggle Bar */}
        <div className="mb-10 flex justify-center">
          <div
            role="tablist"
            aria-label="Bidnix client applications"
            className="glass-panel-light inline-flex rounded-full border border-border p-1.5 shadow-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "desktop"}
              onClick={() => setActiveTab("desktop")}
              className={`font-grotesk flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary ${
                activeTab === "desktop"
                  ? "bg-gold text-textPrimary shadow-sm"
                  : "text-textSecondary hover:text-textPrimary"
              }`}
            >
              <Monitor aria-hidden="true" className="h-4 w-4" />
              <span>Desktop Suite (macOS / Win)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "mobile"}
              onClick={() => setActiveTab("mobile")}
              className={`font-grotesk flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary ${
                activeTab === "mobile"
                  ? "bg-gold text-textPrimary shadow-sm"
                  : "text-textSecondary hover:text-textPrimary"
              }`}
            >
              <Smartphone aria-hidden="true" className="h-4 w-4" />
              <span>Mobile App (iOS / Android)</span>
            </button>
          </div>
        </div>

        {/* Main Showcase Card */}
        <div className="glass-panel-light rounded-2xl border border-border p-6 shadow-card sm:p-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left side info */}
            <div className="space-y-5 lg:col-span-5">
              <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                <RefreshCw
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-amber-800"
                />
                <span>Real-Time Bi-Directional Sync</span>
              </div>

              <h3 className="font-grotesk text-2xl font-bold text-textPrimary sm:text-3xl">
                {activeTab === "desktop"
                  ? "Multi-Monitor Command Center"
                  : "Pocket Auction Cockpit with Instant Push"}
              </h3>

              <p className="font-jakarta text-sm leading-relaxed text-textSecondary sm:text-base">
                {activeTab === "desktop"
                  ? "Built on Electron for reliable desktop auction monitoring. Track live lane feeds, WebSocket bid streams, and broker approvals from one desk."
                  : "Receive instant outbid push alerts, inspect NHTSA recalls and landed-cost calculators, and jump into live lanes from iOS or Android."}
              </p>

              <div className="space-y-2.5 pt-1">
                {[
                  "Sub-second bid sync across web, desktop, and mobile",
                  "Instant outbid push & email alerts for brokers and customers",
                  "Built-in Copart landed-cost, VIN decoder, and NHTSA recall checks",
                  "Dedicated macOS, Windows, iOS, and Android clients",
                ].map((feature) => (
                  <div
                    key={feature}
                    className="font-jakarta flex items-center gap-2.5 text-sm font-medium text-textPrimary"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-goldText"
                    />
                    <span>{feature}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-4 pt-3">
                <MagneticButton href="/login" variant="primary">
                  <span>Open Bidnix Console</span>
                  <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                </MagneticButton>
              </div>
            </div>

            {/* Right side Device Visual Frame */}
            <div className="relative flex items-center justify-center lg:col-span-7">
              {activeTab === "desktop" ? (
                <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-textPrimary p-3 shadow-xl">
                  <div className="flex items-center justify-between rounded-t-xl border-b border-slate-700 px-4 py-2">
                    <div className="flex items-center gap-2" aria-hidden="true">
                      <span className="h-3 w-3 rounded-full bg-red-400" />
                      <span className="h-3 w-3 rounded-full bg-amber-300" />
                      <span className="h-3 w-3 rounded-full bg-emerald-400" />
                    </div>
                    <span className="font-mono text-xs text-slate-300">
                      Bidnix Desktop Workstation
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-300">
                      LIVE FEED
                    </span>
                  </div>

                  <div className="space-y-4 rounded-b-xl p-4 font-mono text-slate-100">
                    <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                      <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-3">
                        <div className="text-slate-300">COPART LANE A</div>
                        <div className="tabular-nums mt-1 text-base font-bold text-amber-300">
                          $42,100
                        </div>
                        <div className="text-[11px] text-emerald-300">
                          Auto-Sniper On
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-3">
                        <div className="text-slate-300">IAAI LANE C</div>
                        <div className="tabular-nums mt-1 text-base font-bold text-blue-300">
                          $18,400
                        </div>
                        <div className="text-[11px] text-slate-300">
                          Watching
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-700 bg-slate-900/60 p-3">
                        <div className="text-slate-300">MANHEIM MAIN</div>
                        <div className="tabular-nums mt-1 text-base font-bold text-emerald-300">
                          WON $29,000
                        </div>
                        <div className="text-[11px] text-emerald-300">
                          Invoice Saved
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-xs">
                      <div>
                        <div className="text-slate-300">ACTIVE BID STREAM</div>
                        <div className="font-bold text-white">
                          2024 Ford F-150 Raptor (Lot #491028)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-emerald-300">
                          TOP BIDDER
                        </div>
                        <div className="tabular-nums text-[11px] text-slate-300">
                          Timer: 00:04s
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative w-64 rounded-[36px] border-4 border-slate-800 bg-textPrimary p-3 shadow-xl">
                  <div
                    className="mx-auto mb-3 h-5 w-24 rounded-full bg-black"
                    aria-hidden="true"
                  />

                  <div className="font-jakarta min-h-[360px] space-y-4 rounded-[26px] bg-slate-900/70 p-4 text-slate-100">
                    <div className="flex items-center justify-between border-b border-slate-700 pb-2 text-xs">
                      <span translate="no" className="font-bold text-white">
                        Bidnix Mobile
                      </span>
                      <Bell
                        aria-hidden="true"
                        className="h-4 w-4 text-amber-300"
                      />
                    </div>

                    <div className="space-y-1.5 rounded-xl border border-gold/40 bg-amber-950/40 p-3 text-xs">
                      <div className="flex items-center gap-1 font-bold text-amber-300">
                        <Zap aria-hidden="true" className="h-3 w-3" /> Outbid
                        Alert
                      </div>
                      <div className="font-semibold text-white">
                        2024 Porsche 911
                      </div>
                      <div className="text-slate-300">
                        Outbid by $500 at Copart
                      </div>
                      <div className="mt-2 rounded-lg bg-gold py-1.5 text-center text-xs font-bold text-textPrimary">
                        One-Tap Raise +$1,000
                      </div>
                    </div>

                    <div className="space-y-1 rounded-xl border border-slate-700 bg-slate-900/60 p-3 text-xs">
                      <div className="text-slate-300">Active Watchlist</div>
                      <div className="font-bold text-white">
                        14 Vehicles Monitored
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
