"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Check, Clock, Gavel } from "lucide-react";

interface HeroSectionProps {
  onOpenEcosystem?: () => void;
}

const PREVIEW_LOTS = [
  {
    lot: "#491028",
    vehicle: "2024 Ford F-150 Raptor",
    yard: "Copart Dallas East · Lane A",
    currentBid: "$42,100",
    maxBid: "$46,500",
    estLanded: "$44,985",
    status: "Leading",
    live: true,
  },
  {
    lot: "#740298",
    vehicle: "2023 Toyota Camry SE",
    yard: "Copart Houston · Lane C",
    currentBid: "$14,200",
    maxBid: "$15,500",
    estLanded: "$15,910",
    status: "Awaiting approval",
    live: false,
  },
  {
    lot: "#628194",
    vehicle: "2022 BMW M340i xDrive",
    yard: "Copart Atlanta North · Lane B",
    currentBid: "$26,800",
    maxBid: "$29,000",
    estLanded: "$29,640",
    status: "Pre-bid queued",
    live: false,
  },
];

export function HeroSection({ onOpenEcosystem }: HeroSectionProps) {
  return (
    <section id="hero" className="relative overflow-hidden bg-background">
      {/* Editorial Scene Hero */}
      <div className="relative mx-auto max-w-6xl px-4 pb-10 pt-12 sm:px-6 sm:pt-20 lg:px-8 lg:pt-24">
        {/* Background Editorial Photograph aligned right with soft blend into #f7f6f3 */}
        <div
          aria-hidden="true"
          className="hero-scene-mask pointer-events-none absolute inset-x-0 top-0 h-[440px] sm:h-[520px] lg:h-[560px]"
        >
          <img
            src="/images/hero-auction-lane.jpg"
            alt=""
            width={1376}
            height={768}
            fetchPriority="high"
            className="h-full w-full object-cover object-[76%_62%] opacity-40 sm:opacity-75 lg:opacity-95"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-background via-background/85 to-transparent lg:via-background/65" />
          <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-background/40" />
        </div>

        {/* Left-aligned Headline & Two Actions on Calm Negative Space */}
        <div className="relative z-10 max-w-xl space-y-6 pb-10 sm:pb-16 lg:pb-20">
          <h1 className="font-grotesk text-balance text-4xl font-medium leading-[1.04] tracking-[-0.03em] text-textPrimary sm:text-5xl lg:text-[56px]">
            Wholesale auto auctions, run from one desk
          </h1>

          <p className="max-w-[34rem] text-base font-normal leading-7 text-textSecondary sm:text-lg">
            Search Copart inventory, calculate landed fees, approve customer
            bids, and execute live lanes across web, desktop, and mobile
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-textPrimary px-5 text-sm font-medium text-white shadow-card transition-[background-color,transform] duration-150 hover:bg-textPrimary/90 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 focus-visible:ring-offset-1"
            >
              <span>Launch console</span>
              <ArrowRight
                aria-hidden="true"
                className="h-4 w-4"
                strokeWidth={1.5}
              />
            </Link>

            <Link
              href="/vehicle-search"
              className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-card px-5 text-sm font-medium text-textPrimary shadow-card transition-colors duration-150 hover:bg-surfaceRaised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 focus-visible:ring-offset-1"
            >
              Search inventory
            </Link>
          </div>
        </div>

        {/* Rising Bidnix Desk Product Preview */}
        <div className="relative z-10 overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
          {/* Window Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-5 py-3">
            <div className="flex items-center gap-2.5">
              <Gavel
                aria-hidden="true"
                className="h-4 w-4 text-textSecondary"
                strokeWidth={1.5}
              />
              <span className="text-sm font-medium text-textPrimary">
                Live bidding desk
              </span>
              <span className="text-xs text-textMuted">Illustrative queue</span>
            </div>

            <div className="flex items-center gap-4 text-xs text-textSecondary">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                />
                <span>Copart Dallas East · Lane A</span>
              </span>
              <span className="hidden font-mono tabular-nums text-textMuted sm:inline">
                3 lots queued
              </span>
            </div>
          </div>

          {/* Desk Table */}
          <div className="p-4 sm:p-5">
            <div className="hidden grid-cols-[96px_minmax(0,1.5fr)_110px_110px_116px_136px] items-center gap-4 border-b border-border px-3 pb-2.5 text-xs font-normal text-textMuted md:grid">
              <span>Lot</span>
              <span>Vehicle and lane</span>
              <span className="text-right">Current bid</span>
              <span className="text-right">Max limit</span>
              <span className="text-right">Est. landed</span>
              <span className="text-right">Status</span>
            </div>

            <div className="divide-y divide-border">
              {PREVIEW_LOTS.map((item) => (
                <div
                  key={item.lot}
                  className="grid grid-cols-1 gap-3 px-3 py-3.5 md:grid-cols-[96px_minmax(0,1.5fr)_110px_110px_116px_136px] md:items-center md:gap-4"
                >
                  <div>
                    <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-textPrimary">
                      {item.lot}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-textPrimary">
                      {item.vehicle}
                    </p>
                    <p className="truncate text-xs text-textMuted">
                      {item.yard}
                    </p>
                  </div>

                  <div className="flex items-center justify-between md:block md:text-right">
                    <span className="text-xs text-textMuted md:hidden">
                      Current bid
                    </span>
                    <span className="font-mono text-sm font-medium tabular-nums text-textPrimary">
                      {item.currentBid}
                    </span>
                  </div>

                  <div className="flex items-center justify-between md:block md:text-right">
                    <span className="text-xs text-textMuted md:hidden">
                      Max limit
                    </span>
                    <span className="font-mono text-sm tabular-nums text-textSecondary">
                      {item.maxBid}
                    </span>
                  </div>

                  <div className="flex items-center justify-between md:block md:text-right">
                    <span className="text-xs text-textMuted md:hidden">
                      Est. landed
                    </span>
                    <span className="font-mono text-sm tabular-nums text-goldText">
                      {item.estLanded}
                    </span>
                  </div>

                  <div className="flex items-center justify-between md:justify-end">
                    <span className="text-xs text-textMuted md:hidden">
                      Status
                    </span>
                    {item.live ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                        />
                        {item.status}
                      </span>
                    ) : item.status === "Awaiting approval" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-goldText">
                        <Clock
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                        />
                        {item.status}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-normal text-textSecondary">
                        <Check
                          aria-hidden="true"
                          className="h-3.5 w-3.5"
                          strokeWidth={1.5}
                        />
                        {item.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quiet Capability Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border bg-background px-5 py-3 text-xs text-textSecondary">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              <span>NHTSA VIN &amp; recall lookup</span>
              <span>Copart buyer-fee estimator</span>
              <span>Broker approval workflow</span>
              <span>Instant outbid push &amp; email alerts</span>
            </div>
            {onOpenEcosystem ? (
              <button
                type="button"
                onClick={onOpenEcosystem}
                className="font-medium text-goldText transition-colors hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30"
              >
                Desktop and mobile clients
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
