"use client";

import React, { useState } from "react";
import {
  KeyRound,
  SlidersHorizontal,
  Cpu,
  Trophy,
  CheckCircle,
  ArrowRight,
  Activity,
} from "lucide-react";
import { MagneticButton } from "../ui/MagneticButton";

const STEPS = [
  {
    id: "01",
    title: "Link Auction Accounts",
    subtitle: "Secure Multi-Platform Binding",
    description:
      "Connect your Copart, IAAI, and Manheim buyer accounts with AES-256 encrypted credentials and managed session keep-alive.",
    icon: KeyRound,
    badge: "Step 1 • Authentication",
    details: [
      "Encrypted Buyer Credentials",
      "Multi-Account Fast Switch",
      "Automatic Proxy Keep-Alive",
    ],
    simData: {
      status: "Connected & Authenticated",
      account: "Copart #842019 (Dealer Pro)",
      tokenState: "Active Token AES-256",
      latency: "4ms",
    },
  },
  {
    id: "02",
    title: "Set Parameters & Bid Limits",
    subtitle: "Smart Margin Protection",
    description:
      "Configure max bid ceilings, Copart buyer-fee calculations, and broker approval guardrails before a lane goes live.",
    icon: SlidersHorizontal,
    badge: "Step 2 • Configuration",
    details: [
      "Max Bid Guardrails",
      "Dynamic Fee Calculator",
      "Broker Approval Desk",
    ],
    simData: {
      status: "Rules Engaged",
      maxBid: "$34,500 USD",
      estimatedFees: "$840 USD",
      marginProtect: "ENABLED (Max +$500)",
    },
  },
  {
    id: "03",
    title: "Automated Bidding Takes Over",
    subtitle: "Low-Latency Live Execution",
    description:
      "Distributed cloud workers monitor live auction lanes and execute approved bids right up to your configured ceiling.",
    icon: Cpu,
    badge: "Step 3 • Execution",
    details: [
      "WebSocket Live Feed",
      "Sub-10ms Execution Signal",
      "Instant Outbid Alerts",
    ],
    simData: {
      status: "Bidding Active",
      currentBid: "$32,100",
      timeRemaining: "00:03.2s",
      signalState: "OPTIMAL (2ms Ping)",
    },
  },
  {
    id: "04",
    title: "Secure the Win & Track Invoices",
    subtitle: "Automated Post-Auction Workflow",
    description:
      "Once won, Bidnix tracks invoices, reconciles customer payments, and sends branded invoice summaries with one click.",
    icon: Trophy,
    badge: "Step 4 • Post-Sale",
    details: [
      "Invoice PDF & Email",
      "Payment Reconciliation",
      "Customer Ledger Sync",
    ],
    simData: {
      status: "LOT WON #3910482",
      finalPrice: "$32,600 USD",
      invoiceStatus: "Generated & Ready",
      dispatch: "Ready for Pickup",
    },
  },
];

export function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState(0);

  return (
    <section
      id="how-it-works"
      className="relative border-y border-border/80 bg-card py-16 md:py-24"
    >
      <div className="bg-dots-pattern pointer-events-none absolute inset-0 opacity-50" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mx-auto mb-12 max-w-3xl space-y-3 text-center">
          <h2 className="font-grotesk text-balance text-3xl font-bold tracking-tight text-textPrimary sm:text-5xl">
            How <span translate="no">Bidnix</span> Streamlines Every Auction
            Lane
          </h2>
          <p className="font-jakarta text-base text-textSecondary sm:text-lg">
            From account linking to invoice reconciliation, every desk step
            stays synchronized with your team.
          </p>
        </div>

        {/* Step Selector & Simulator Grid */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Column: Interactive Steps */}
          <div className="space-y-3 lg:col-span-6">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isActive = activeStep === idx;
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveStep(idx)}
                  className={`w-full rounded-2xl border p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary ${
                    isActive
                      ? "glass-panel-blue border-blue-400/80 shadow-md"
                      : "border-border bg-background/70 hover:bg-card"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`font-grotesk flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        isActive
                          ? "bg-gold text-textPrimary shadow-sm"
                          : "bg-border text-textSecondary"
                      }`}
                    >
                      <Icon aria-hidden="true" className="h-5 w-5" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-grotesk text-xs font-bold text-goldText">
                          {step.badge}
                        </span>
                        <span className="font-mono text-xs font-semibold text-textSecondary">
                          {step.id}
                        </span>
                      </div>
                      <h3 className="font-grotesk text-lg font-bold text-textPrimary">
                        {step.title}
                      </h3>
                      <p className="font-jakarta pt-0.5 text-sm leading-relaxed text-textSecondary">
                        {step.description}
                      </p>

                      {isActive && (
                        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-blue-200/70 pt-3 sm:grid-cols-3">
                          {step.details.map((detail) => (
                            <div
                              key={detail}
                              className="font-jakarta flex items-center gap-1.5 text-xs font-medium text-textPrimary"
                            >
                              <CheckCircle
                                aria-hidden="true"
                                className="h-3.5 w-3.5 shrink-0 text-goldText"
                              />
                              <span>{detail}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Column: Live Simulator Screen */}
          <div className="sticky top-28 lg:col-span-6">
            <div className="glass-panel-light w-full space-y-5 rounded-2xl border border-border p-6 shadow-card sm:p-7">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-3 w-3 rounded-full bg-red-400"
                    aria-hidden="true"
                  />
                  <div
                    className="h-3 w-3 rounded-full bg-amber-300"
                    aria-hidden="true"
                  />
                  <div
                    className="h-3 w-3 rounded-full bg-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="ml-1 font-mono text-xs text-textSecondary">
                    simulator://bidnix-engine
                  </span>
                </div>
                <div className="font-grotesk flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900">
                  <Activity aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Interactive Preview</span>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-jakarta text-xs font-medium text-textSecondary">
                    Current Phase
                  </span>
                  <span className="font-grotesk rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                    {STEPS[activeStep].subtitle}
                  </span>
                </div>

                <div className="space-y-3 rounded-xl bg-textPrimary p-5 font-mono text-sm text-slate-100 shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-700 pb-2 text-xs text-slate-300">
                    <span>SYSTEM STATE</span>
                    <span className="font-bold text-emerald-300">
                      {STEPS[activeStep].simData.status}
                    </span>
                  </div>

                  {Object.entries(STEPS[activeStep].simData).map(
                    ([key, val]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between text-xs sm:text-sm"
                      >
                        <span className="uppercase text-slate-300">
                          {key.replace(/([A-Z])/g, " $1")}:
                        </span>
                        <span className="tabular-nums font-bold text-amber-300">
                          {val}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-background p-4">
                <div className="font-jakarta flex justify-between text-xs font-semibold text-textSecondary">
                  <span>Execution Latency Benchmark</span>
                  <span className="font-mono text-goldText">
                    1.8 ms (Sub-10 ms Target)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-border">
                  <div className="h-2.5 w-[94%] rounded-full bg-gold" />
                </div>
              </div>

              <div className="pt-1 text-center">
                <MagneticButton
                  href="/login"
                  variant="primary"
                  className="w-full justify-center"
                >
                  <span>Open Bidnix Console</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </MagneticButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
