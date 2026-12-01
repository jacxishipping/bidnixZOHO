"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Monitor, Smartphone } from "lucide-react";

export function EcosystemSection() {
  const [activeClient, setActiveClient] = useState<"desktop" | "mobile">(
    "desktop",
  );

  return (
    <section id="ecosystem" className="bg-background py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-3">
            <h2 className="font-grotesk text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-textPrimary sm:text-4xl">
              Bid from desktop, manage on mobile
            </h2>
            <p className="text-base leading-6 text-textSecondary">
              Monitor live auction lanes at your workstation, or review outbid
              alerts and approve limits from your phone
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Bidnix client applications"
            className="inline-flex w-fit rounded-lg border border-border bg-card p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeClient === "desktop"}
              onClick={() => setActiveClient("desktop")}
              className={`inline-flex h-8 items-center gap-2 rounded-md px-3.5 text-xs font-medium transition-colors duration-150 ${
                activeClient === "desktop"
                  ? "bg-textPrimary text-white"
                  : "text-textSecondary hover:text-textPrimary"
              }`}
            >
              <Monitor
                aria-hidden="true"
                className="h-3.5 w-3.5"
                strokeWidth={1.5}
              />
              <span>Desktop (macOS / Win)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeClient === "mobile"}
              onClick={() => setActiveClient("mobile")}
              className={`inline-flex h-8 items-center gap-2 rounded-md px-3.5 text-xs font-medium transition-colors duration-150 ${
                activeClient === "mobile"
                  ? "bg-textPrimary text-white"
                  : "text-textSecondary hover:text-textPrimary"
              }`}
            >
              <Smartphone
                aria-hidden="true"
                className="h-3.5 w-3.5"
                strokeWidth={1.5}
              />
              <span>Mobile (iOS / Android)</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Client Description */}
            <div className="space-y-5 lg:col-span-5">
              <h3 className="font-grotesk text-2xl font-medium tracking-[-0.02em] text-textPrimary">
                {activeClient === "desktop"
                  ? "Multi-lane workstation"
                  : "Mobile auction cockpit"}
              </h3>

              <p className="text-sm leading-6 text-textSecondary">
                {activeClient === "desktop"
                  ? "Native Electron wrapper pointed directly at your Bidnix workspace for dedicated full-screen lane monitoring and desk approvals."
                  : "React Native iOS and Android app with a thumb-zone live bidding dial, NHTSA recall lookups, landed-cost calculator, and Expo push alerts."}
              </p>

              <ul className="space-y-2.5">
                {[
                  "Real-time bid sync across web, desktop, and mobile",
                  "Instant outbid push and email notifications",
                  "Built-in Copart fee estimator and VIN recall checks",
                  "Role-scoped views for admins, dealers, brokers, and buyers",
                ].map((feature) => (
                  <li
                    key={feature}
                    className="flex items-center gap-2.5 text-sm text-textPrimary"
                  >
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-goldText"
                      strokeWidth={1.5}
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-textPrimary px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-textPrimary/90 active:scale-[0.98]"
                >
                  <span>Open Bidnix console</span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="h-4 w-4"
                    strokeWidth={1.5}
                  />
                </Link>
              </div>
            </div>

            {/* Client Frame */}
            <div className="flex items-center justify-center lg:col-span-7">
              {activeClient === "desktop" ? (
                <div className="w-full overflow-hidden rounded-xl border border-border bg-background">
                  <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2.5 text-xs">
                    <span className="font-medium text-textPrimary">
                      Bidnix Desktop
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-800">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                      />
                      3 lanes connected
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-border bg-card p-3">
                        <p className="text-xs text-textMuted">Copart Lane A</p>
                        <p className="mt-1 font-mono text-lg font-medium tabular-nums text-textPrimary">
                          $42,100
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          Leading
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-3">
                        <p className="text-xs text-textMuted">IAAI Lane C</p>
                        <p className="mt-1 font-mono text-lg font-medium tabular-nums text-textPrimary">
                          $18,400
                        </p>
                        <p className="mt-0.5 text-xs text-textSecondary">
                          Watching
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-3">
                        <p className="text-xs text-textMuted">Manheim Main</p>
                        <p className="mt-1 font-mono text-lg font-medium tabular-nums text-textPrimary">
                          $29,000
                        </p>
                        <p className="mt-0.5 text-xs text-goldText">
                          Invoice issued
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3 text-xs">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono tabular-nums text-textPrimary">
                          #491028
                        </span>
                        <span className="font-medium text-textPrimary">
                          2024 Ford F-150 Raptor
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-emerald-800">
                        00:04s
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="w-72 overflow-hidden rounded-2xl border border-border bg-background shadow-elevated">
                  <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3 text-xs">
                    <span
                      translate="no"
                      className="font-medium text-textPrimary"
                    >
                      Bidnix Mobile
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-emerald-800">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                      />
                      Live
                    </span>
                  </div>

                  <div className="space-y-3 p-4">
                    <div className="rounded-xl border border-border bg-card p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-goldText">
                          Outbid alert
                        </span>
                        <span className="font-mono tabular-nums text-textMuted">
                          #491028
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-medium text-textPrimary">
                        2024 Ford F-150 Raptor
                      </p>
                      <p className="mt-0.5 text-textSecondary">
                        Current bid raised by $500
                      </p>
                      <div className="mt-3 rounded-lg bg-textPrimary py-2 text-center text-xs font-medium text-white">
                        Raise bid +$500
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-3 text-xs">
                      <span className="text-textSecondary">
                        Active watchlist
                      </span>
                      <span className="font-mono font-medium tabular-nums text-textPrimary">
                        14 lots
                      </span>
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
