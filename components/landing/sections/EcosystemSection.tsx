'use client';

import React, { useState } from 'react';
import {
  Monitor,
  Smartphone,
  RefreshCw,
  Bell,
  Layers,
  Zap,
  CheckCircle2,
  Shield,
  ArrowUpRight,
} from 'lucide-react';
import { MagneticButton } from '../ui/MagneticButton';

export function EcosystemSection() {
  const [activeTab, setActiveTab] = useState<'desktop' | 'mobile'>('desktop');

  return (
    <section id="ecosystem" className="bg-grid-pattern relative overflow-hidden py-24 md:py-32">
      {/* Glow Orbs */}
      <div className="pointer-events-none absolute left-1/4 top-1/2 h-[400px] w-[400px] rounded-full bg-gold/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="mx-auto mb-14 max-w-3xl space-y-4 text-center">
          <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-blue-800">
            <Layers className="h-3.5 w-3.5 text-gold" />
            <span>Cross-Platform Superiority</span>
          </div>
          <h2 className="font-grotesk text-3xl font-extrabold tracking-tight text-textPrimary sm:text-5xl">
            Native Desktop Power. <br />
            Mobile Agility.
          </h2>
          <p className="font-jakarta text-base text-textSecondary sm:text-lg">
            Monitor 20 auction lanes simultaneously on your workstation, or receive instant outbid
            push alerts on your phone.
          </p>
        </div>

        {/* Tab Toggle Bar */}
        <div className="mb-12 flex justify-center">
          <div className="glass-panel-light inline-flex rounded-full border border-border p-1.5 shadow-sm">
            <button
              onClick={() => setActiveTab('desktop')}
              className={`font-grotesk flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition-all ${
                activeTab === 'desktop'
                  ? 'bg-gold text-white shadow-md shadow-gold/25'
                  : 'text-textSecondary hover:text-textPrimary'
              }`}
            >
              <Monitor className="h-4 w-4" />
              <span>Desktop Suite (macOS / Win)</span>
            </button>
            <button
              onClick={() => setActiveTab('mobile')}
              className={`font-grotesk flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition-all ${
                activeTab === 'mobile'
                  ? 'bg-gold text-textPrimary shadow-md shadow-gold/25'
                  : 'text-textSecondary hover:text-textPrimary'
              }`}
            >
              <Smartphone className="h-4 w-4" />
              <span>Mobile App (iOS / Android)</span>
            </button>
          </div>
        </div>

        {/* Main Mockup Showcase Card */}
        <div className="glass-panel-light rounded-3xl border border-border/90 p-6 shadow-2xl sm:p-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left side info */}
            <div className="space-y-6 lg:col-span-5">
              <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-gold" />
                <span>Real-Time Bi-Directional Sync</span>
              </div>

              <h3 className="font-grotesk text-2xl font-extrabold text-textPrimary sm:text-3xl">
                {activeTab === 'desktop'
                  ? 'Multi-Monitor Command Center'
                  : 'Pocket Sniper with Instant Push'}
              </h3>

              <p className="font-jakarta text-sm leading-relaxed text-textSecondary sm:text-base">
                {activeTab === 'desktop'
                  ? 'Built with native Electron architecture for maximum hardware acceleration. Handle live video feeds, real-time WebSocket socket channels, and automated bulk CSV bidding.'
                  : 'Receive push notifications in less than 50ms when an outbid occurs. Approve limit increases with Biometric FaceID in a single tap.'}
              </p>

              <div className="space-y-3 pt-2">
                {[
                  'Sub-second Bid Sync across desktop and mobile',
                  'Custom Sound Alerts for incoming outbids & wins',
                  'Off-line Queueing & Automatic reconnect proxy',
                  'Dedicated macOS Apple Silicon & Windows x64 builds',
                ].map((feature, fIdx) => (
                  <div
                    key={fIdx}
                    className="font-jakarta flex items-center gap-2.5 text-sm font-medium text-textPrimary"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-gold" />
                    <span>{feature}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-4 pt-4">
                <MagneticButton href="/login" variant="primary">
                  <span>Download Installation Package</span>
                  <ArrowUpRight className="h-4 w-4" />
                </MagneticButton>
              </div>
            </div>

            {/* Right side Device Visual Frame */}
            <div className="relative flex items-center justify-center lg:col-span-7">
              {activeTab === 'desktop' ? (
                /* MacBook Pro CSS Mockup Frame */
                <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-textPrimary p-3 shadow-2xl transition-transform hover:scale-[1.01]">
                  {/* Laptop Screen Top bar */}
                  <div className="flex items-center justify-between rounded-t-xl border-b border-textPrimary bg-textPrimary px-4 py-2">
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 rounded-full bg-red-500" />
                      <span className="h-3 w-3 rounded-full bg-gold" />
                      <span className="h-3 w-3 rounded-full bg-gold" />
                    </div>
                    <span className="font-mono text-xs text-textSecondary">
                      JXbidding Desktop Workstation v2.6
                    </span>
                    <span className="font-mono text-xs text-emerald-400">LIVE FEED</span>
                  </div>

                  {/* Inner Dashboard Preview Grid */}
                  <div className="space-y-4 rounded-b-xl bg-textPrimary p-4 font-mono text-slate-100">
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="rounded-lg border border-textPrimary bg-textPrimary p-3">
                        <div className="text-textSecondary">COPART LANE A</div>
                        <div className="mt-1 text-base font-bold text-amber-400">$42,100</div>
                        <div className="text-[10px] text-emerald-400">Auto-Sniper On</div>
                      </div>
                      <div className="rounded-lg border border-textPrimary bg-textPrimary p-3">
                        <div className="text-textSecondary">IAAI LANE C</div>
                        <div className="mt-1 text-base font-bold text-blue-400">$18,400</div>
                        <div className="text-[10px] text-textSecondary">Watching</div>
                      </div>
                      <div className="rounded-lg border border-textPrimary bg-textPrimary p-3">
                        <div className="text-textSecondary">MANHEIM MAIN</div>
                        <div className="mt-1 text-base font-bold text-emerald-400">WON $29,000</div>
                        <div className="text-[10px] text-emerald-400">Invoice Saved</div>
                      </div>
                    </div>

                    {/* Simulated live chart */}
                    <div className="flex items-center justify-between rounded-lg border border-textPrimary bg-textPrimary p-3 text-xs">
                      <div>
                        <div className="text-textSecondary">ACTIVE BID STREAM</div>
                        <div className="font-bold text-white">
                          2024 Ford F-150 Raptor (Lot #491028)
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-emerald-400">TOP BIDDER</div>
                        <div className="text-[10px] text-textSecondary">Timer: 00:04s</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* Mobile Phone Frame Mockup */
                <div className="relative w-64 rounded-[40px] border-4 border-textPrimary bg-textPrimary p-3 shadow-2xl transition-transform hover:scale-105">
                  {/* Dynamic Island Notch */}
                  <div className="mx-auto mb-3 h-5 w-24 rounded-full bg-black" />

                  <div className="font-jakarta min-h-[380px] space-y-4 rounded-[30px] bg-textPrimary p-4 text-slate-100">
                    <div className="flex items-center justify-between border-b border-textPrimary pb-2 text-xs">
                      <span className="font-bold">JXbidding Mobile</span>
                      <Bell className="h-4 w-4 animate-bounce text-amber-400" />
                    </div>

                    <div className="space-y-1 rounded-xl border border-gold/40 bg-gold/20 p-3 text-xs">
                      <div className="flex items-center gap-1 font-bold text-amber-400">
                        <Zap className="h-3 w-3" /> OUTBID ALERT
                      </div>
                      <div className="text-white">2024 Porsche 911</div>
                      <div className="text-slate-300">Outbid by $500 at Copart</div>
                      <button className="mt-2 w-full rounded-lg bg-gold py-1.5 text-xs font-bold text-textPrimary">
                        One-Tap Raise +$1,000
                      </button>
                    </div>

                    <div className="space-y-1 rounded-xl border border-textPrimary bg-textPrimary p-3 text-xs">
                      <div className="text-textSecondary">Active Watchlist</div>
                      <div className="font-bold text-white">14 Vehicles Monitored</div>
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
