'use client';

import React, { useState } from 'react';
import {
  KeyRound,
  SlidersHorizontal,
  Cpu,
  Trophy,
  CheckCircle,
  ArrowRight,
  ShieldCheck,
  Zap,
  Activity,
} from 'lucide-react';
import { MagneticButton } from '../ui/MagneticButton';

const STEPS = [
  {
    id: '01',
    title: 'Link Auction Accounts',
    subtitle: 'Secure Multi-Platform Binding',
    description:
      'Connect your Copart, IAAI, and Manheim buyer accounts with bank-grade AES-256 tokenized authentication. Zero credentials stored in plaintext.',
    icon: KeyRound,
    badge: 'Step 1 • Authentication',
    details: [
      'Encrypted Buyer Credentials',
      'Multi-Account Fast Switch',
      'Automatic Proxy Keep-Alive',
    ],
    simData: {
      status: 'Connected & Authenticated',
      account: 'Copart #842019 (Dealer Pro)',
      tokenState: 'Active Token AES-256',
      latency: '4ms',
    },
  },
  {
    id: '02',
    title: 'Set Parameters & Bid Limits',
    subtitle: 'Smart Margin Protection',
    description:
      'Configure max bid ceilings, buyer fee calculations, and automated increment limits. Prevent over-bidding with strict rules.',
    icon: SlidersHorizontal,
    badge: 'Step 2 • Configuration',
    details: ['Max Bid Guardrails', 'Dynamic Fee Calculator', 'Custom Condition Rules'],
    simData: {
      status: 'Rules Engaged',
      maxBid: '$34,500 USD',
      estimatedFees: '$840 USD',
      marginProtect: 'ENABLED (Max +$500)',
    },
  },
  {
    id: '03',
    title: 'Autonomous Sniper Takes Over',
    subtitle: 'Sub-10ms Millisecond Snipe',
    description:
      'Our distributed cloud worker engine monitors live auction feeds and places winning bids in the final fraction of a second before timer expiry.',
    icon: Cpu,
    badge: 'Step 3 • Execution',
    details: ['WebSocket Live Feed', 'Sub-10ms Execution Signal', 'Anti-Outbid Response Engine'],
    simData: {
      status: 'Sniping Active',
      currentBid: '$32,100',
      timeRemaining: '00:03.2s',
      signalState: 'OPTIMAL (2ms Ping)',
    },
  },
  {
    id: '04',
    title: 'Secure the Win & Track Title',
    subtitle: 'Automated Post-Auction Workflow',
    description:
      'Once won, JXbidding instantly pulls invoice PDFs, records bill of sale data, and triggers dispatch notices to your transport carriers.',
    icon: Trophy,
    badge: 'Step 4 • Victory',
    details: ['Instant Invoice Parsing', 'Bill of Sale Auto-Archive', 'Transport Dispatch Trigger'],
    simData: {
      status: 'LOT WON #3910482',
      finalPrice: '$32,600 USD',
      invoiceStatus: 'Generated & Signed',
      dispatch: 'Ready for Pickup',
    },
  },
];

export function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState(0);

  return (
    <section
      id="how-it-works"
      className="relative border-y border-slate-200/80 bg-white py-24 md:py-32"
    >
      {/* Background Accent Lines */}
      <div className="bg-dots-pattern pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mx-auto mb-16 max-w-3xl space-y-4 text-center sm:mb-20">
          <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-800">
            <Zap className="h-3.5 w-3.5 text-amber-600" />
            <span>Autonomous Workflow</span>
          </div>
          <h2 className="font-grotesk text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            How JXbidding Outperforms <br className="hidden sm:inline" />
            Human Bidders Every Time.
          </h2>
          <p className="font-jakarta text-base text-slate-600 sm:text-lg">
            From account linking to instant victory tracking, our automated workflow eliminates
            latency, human panic, and costly overbids.
          </p>
        </div>

        {/* Step Selector & Simulator Grid */}
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          {/* Left Column: Interactive Steps Timeline */}
          <div className="space-y-4 lg:col-span-6">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isActive = activeStep === idx;
              return (
                <div
                  key={step.id}
                  onClick={() => setActiveStep(idx)}
                  className={`cursor-pointer rounded-2xl border p-6 transition-all duration-300 ${
                    isActive
                      ? 'glass-panel-blue scale-[1.01] border-blue-400/80 shadow-lg'
                      : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`font-grotesk flex h-12 w-12 items-center justify-center rounded-xl text-lg font-bold transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>

                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-grotesk text-xs font-bold uppercase tracking-wider text-blue-600">
                          {step.badge}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-400">
                          {step.id}
                        </span>
                      </div>
                      <h3 className="font-grotesk text-xl font-bold text-slate-900">
                        {step.title}
                      </h3>
                      <p className="font-jakarta pt-1 text-sm leading-relaxed text-slate-600">
                        {step.description}
                      </p>

                      {/* Detail points */}
                      {isActive && (
                        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-blue-200/60 pt-3 sm:grid-cols-3">
                          {step.details.map((d, dIdx) => (
                            <div
                              key={dIdx}
                              className="font-jakarta flex items-center gap-1.5 text-xs font-medium text-slate-700"
                            >
                              <CheckCircle className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>{d}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Live Simulator Screen */}
          <div className="sticky top-28 lg:col-span-6">
            <div className="glass-panel-light w-full space-y-6 rounded-3xl border border-slate-200/90 p-6 shadow-2xl sm:p-8">
              {/* Top Header of Simulator */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <div className="h-3 w-3 rounded-full bg-red-500" />
                  <div className="h-3 w-3 rounded-full bg-amber-500" />
                  <div className="h-3 w-3 rounded-full bg-emerald-500" />
                  <span className="ml-2 font-mono text-xs text-slate-400">
                    simulator://engine-v2.6
                  </span>
                </div>
                <div className="font-grotesk flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-600">
                  <Activity className="h-3.5 w-3.5 animate-pulse" />
                  <span>Interactive Live View</span>
                </div>
              </div>

              {/* Step Display Card */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-jakarta text-xs font-medium text-slate-500">
                    Current Phase
                  </span>
                  <span className="font-grotesk rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900 text-slate-900">
                    {STEPS[activeStep].subtitle}
                  </span>
                </div>

                <div className="space-y-3 rounded-2xl bg-slate-950 p-5 font-mono text-sm text-slate-100 shadow-inner">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2 text-xs text-slate-400">
                    <span>SYSTEM STATE</span>
                    <span className="font-bold text-emerald-400">
                      {STEPS[activeStep].simData.status}
                    </span>
                  </div>

                  {Object.entries(STEPS[activeStep].simData).map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between text-xs sm:text-sm">
                      <span className="uppercase text-slate-400">
                        {key.replace(/([A-Z])/g, ' $1')}:
                      </span>
                      <span className="font-bold text-amber-400">{val}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Graphical Execution Gauge */}
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="font-jakarta flex justify-between text-xs font-semibold text-slate-700">
                  <span>Execution Latency Benchmark</span>
                  <span className="font-mono text-blue-600">1.8ms (Sub-10ms Target)</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="h-2.5 w-[94%] rounded-full bg-gradient-to-r from-blue-600 to-amber-500" />
                </div>
              </div>

              <div className="pt-2 text-center">
                <MagneticButton href="/login" variant="primary" className="w-full justify-center">
                  <span>Try Interactive Demo Console</span>
                  <ArrowRight className="ml-1 h-4 w-4" />
                </MagneticButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
