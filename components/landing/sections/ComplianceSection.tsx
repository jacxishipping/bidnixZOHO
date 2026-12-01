"use client";

import React from "react";

const GOVERNANCE_ITEMS = [
  {
    title: "Licensed buyer rules",
    body: "Automated bidding follows official buyer registration rules, increment ladders, and fee schedules set by Copart, IAAI, and Manheim.",
  },
  {
    title: "Fair-play rate limits",
    body: "Request throttling and queued execution protect upstream auction servers and keep linked buyer sessions healthy.",
  },
  {
    title: "Private desk data",
    body: "Max bid limits, watchlists, customer balances, and invoice ledgers remain scoped strictly to authorized tenant accounts.",
  },
];

export function ComplianceSection() {
  return (
    <section
      id="compliance"
      className="border-t border-border bg-background py-16"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 max-w-2xl space-y-2">
          <h2 className="font-grotesk text-2xl font-medium tracking-[-0.02em] text-textPrimary sm:text-3xl">
            Policy compliance and auction governance
          </h2>
          <p className="text-sm leading-6 text-textSecondary">
            Built for licensed US auto dealers, brokers, and verified buyers
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {GOVERNANCE_ITEMS.map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-border bg-card p-5 shadow-card"
            >
              <h3 className="text-base font-medium text-textPrimary">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-textSecondary">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
