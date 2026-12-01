"use client";

import React from "react";
import {
  FileCheck2,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Flag,
} from "lucide-react";

export function ComplianceSection() {
  return (
    <section
      id="compliance"
      className="bg-grid-pattern relative overflow-hidden py-16"
    >
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="glass-panel-light space-y-8 rounded-2xl border border-border p-8 shadow-card sm:p-10">
          {/* Header */}
          <div className="max-w-3xl space-y-3">
            <h2 className="font-grotesk text-balance text-3xl font-bold tracking-tight text-textPrimary sm:text-4xl">
              Policy Compliance &amp; Respect for USA Auction Terms
            </h2>
            <p className="font-jakarta text-base leading-relaxed text-textSecondary sm:text-lg">
              Fair bidding, request throttling, and customer data privacy are
              built into the core platform.
            </p>
          </div>

          {/* 3 Pillar Columns */}
          <div className="grid grid-cols-1 gap-8 border-t border-border pt-8 md:grid-cols-3">
            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
                <FileCheck2 aria-hidden="true" className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-textPrimary">
                Licensed Buyer Governance
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-textSecondary">
                Automated bidding follows official buyer registration rules,
                increment schedules, and fee policies set by Copart, IAAI, and
                Manheim.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
                <Flag aria-hidden="true" className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-textPrimary">
                Fair-Play Rate Limiting
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-textSecondary">
                <span translate="no">Bidnix</span> enforces request throttling
                and job queueing to protect upstream auction infrastructure and
                keep buyer accounts healthy.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800">
                <Lock aria-hidden="true" className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-textPrimary">
                Confidential Bid Strategy
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-textSecondary">
                Your max bids, watchlists, and customer balances stay private to
                your authorized dealer and broker accounts.
              </p>
            </div>
          </div>

          {/* Verified Standards Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck
                aria-hidden="true"
                className="h-6 w-6 text-goldText"
              />
              <span className="font-grotesk text-sm font-bold text-textPrimary">
                USA Auto Auction Desk Safeguards
              </span>
            </div>
            <div className="font-jakarta flex flex-wrap items-center gap-5 text-xs font-semibold text-textSecondary">
              <span className="flex items-center gap-1.5">
                <CheckCircle2
                  aria-hidden="true"
                  className="h-4 w-4 text-goldText"
                />{" "}
                Audited Approvals
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2
                  aria-hidden="true"
                  className="h-4 w-4 text-goldText"
                />{" "}
                Throttled Queueing
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2
                  aria-hidden="true"
                  className="h-4 w-4 text-goldText"
                />{" "}
                Encrypted Sessions
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
