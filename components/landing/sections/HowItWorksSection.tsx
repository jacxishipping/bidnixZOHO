"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

const STEPS = [
  {
    id: "01",
    title: "Connect buyer accounts",
    subtitle: "Encrypted account vault",
    description:
      "Link Copart, IAAI, and Manheim buyer credentials inside an AES-256-GCM vault with server-isolated session cookies.",
    details: [
      "Encrypted credentials at rest",
      "Role-scoped broker grants",
      "Automated session keep-alive",
    ],
    simData: [
      {
        label: "State",
        value: "Session authenticated",
        tone: "positive" as const,
      },
      { label: "Buyer account", value: "Copart #842019" },
      { label: "Credential storage", value: "AES-256-GCM vault" },
      { label: "Proxy routing", value: "Dedicated session" },
    ],
  },
  {
    id: "02",
    title: "Underwrite lot and max bid",
    subtitle: "Landed-cost guardrails",
    description:
      "Decode the VIN, pull open NHTSA safety recalls, estimate Copart buyer fees, and set an approved bid ceiling before the lane opens.",
    details: [
      "NHTSA VIN & recall checks",
      "Copart fee estimator",
      "Salvage max-bid guardrail",
    ],
    simData: [
      { label: "Lot", value: "#491028" },
      { label: "Approved max bid", value: "$34,500" },
      { label: "Estimated buyer fees", value: "$1,045" },
      {
        label: "Guardrail status",
        value: "Enforced on desk",
        tone: "positive" as const,
      },
    ],
  },
  {
    id: "03",
    title: "Execute live auction lanes",
    subtitle: "Web, desktop, and mobile sync",
    description:
      "Run live Copart lanes from the browser, desktop workstation, or mobile cockpit with instant outbid notifications.",
    details: [
      "Live countdown cockpit",
      "Instant outbid alerts",
      "Broker approval queueing",
    ],
    simData: [
      { label: "Lane", value: "Copart Dallas East · A" },
      { label: "Current bid", value: "$32,100" },
      {
        label: "Desk approval",
        value: "Approved & queued",
        tone: "positive" as const,
      },
      { label: "Alert channel", value: "Push + email" },
    ],
  },
  {
    id: "04",
    title: "Reconcile invoices and payments",
    subtitle: "Post-sale accounting",
    description:
      "Generate printable invoices, send branded invoice emails to customers, and track payment statuses and reversals cleanly.",
    details: [
      "Printable PDF invoice view",
      "One-click invoice email",
      "Customer balance ledger",
    ],
    simData: [
      { label: "Lot won", value: "#391048" },
      { label: "Final hammer", value: "$32,600" },
      {
        label: "Invoice status",
        value: "Issued and emailed",
        tone: "positive" as const,
      },
      { label: "Ledger", value: "Synced to customer" },
    ],
  },
];

export function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState(0);
  const current = STEPS[activeStep];

  return (
    <section id="how-it-works" className="bg-background py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl space-y-3">
          <h2 className="font-grotesk text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-textPrimary sm:text-4xl">
            How <span translate="no">Bidnix</span> runs an auction from intake
            to invoice
          </h2>
          <p className="text-base leading-6 text-textSecondary">
            Every step from credential setup to customer billing stays in one
            role-scoped workflow
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Step Selector List */}
          <div className="space-y-2 lg:col-span-6">
            {STEPS.map((step, idx) => {
              const isActive = activeStep === idx;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveStep(idx)}
                  className={`w-full rounded-xl border p-5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/30 ${
                    isActive
                      ? "border-textPrimary/20 bg-card shadow-card"
                      : "border-transparent bg-transparent hover:border-border hover:bg-card/60"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <span
                      className={`mt-0.5 font-mono text-xs tabular-nums ${
                        isActive
                          ? "font-medium text-goldText"
                          : "text-textMuted"
                      }`}
                    >
                      {step.id}
                    </span>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h3 className="text-base font-medium text-textPrimary">
                        {step.title}
                      </h3>
                      <p className="text-sm leading-6 text-textSecondary">
                        {step.description}
                      </p>

                      {isActive ? (
                        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border pt-3">
                          {step.details.map((detail) => (
                            <li
                              key={detail}
                              className="inline-flex items-center gap-1.5 text-xs text-textSecondary"
                            >
                              <Check
                                aria-hidden="true"
                                className="h-3.5 w-3.5 text-goldText"
                                strokeWidth={1.5}
                              />
                              <span>{detail}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Step Inspector Card */}
          <div className="lg:sticky lg:top-24 lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
              <div className="flex items-center justify-between border-b border-border bg-background px-5 py-3">
                <span className="font-mono text-xs text-textMuted">
                  Step {current.id} · {current.subtitle}
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-textSecondary">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-emerald-600"
                  />
                  Active preview
                </span>
              </div>

              <div className="space-y-5 p-6">
                <div className="divide-y divide-border rounded-xl border border-border bg-background px-4">
                  {current.simData.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-4 py-3 text-sm"
                    >
                      <span className="text-textSecondary">{row.label}</span>
                      <span
                        className={`font-mono text-xs font-medium tabular-nums ${
                          row.tone === "positive"
                            ? "text-emerald-800"
                            : "text-textPrimary"
                        }`}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>

                <Link
                  href="/login"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-textPrimary px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-textPrimary/90 active:scale-[0.98]"
                >
                  <span>Open Bidnix console</span>
                  <ArrowRight
                    aria-hidden="true"
                    className="h-4 w-4"
                    strokeWidth={1.5}
                  />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
