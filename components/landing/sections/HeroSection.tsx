'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Zap,
  Play,
  CheckCircle2,
  TrendingUp,
  Layers,
  Activity,
} from 'lucide-react';
import { MagneticButton } from '../ui/MagneticButton';

export function HeroSection() {
  const [liveBidCount, setLiveBidCount] = useState(148209);
  const [activeWinNotification, setActiveWinNotification] = useState({
    lot: '2024 PORSCHE 911 GT3 RS',
    amount: '$184,500',
    auction: 'Copart Dallas East',
    saved: '$22,400',
  });

  // Dynamic live simulated win notifications ticking up
  useEffect(() => {
    const interval = setInterval(() => {
      setLiveBidCount((prev) => prev + Math.floor(Math.random() * 3) + 1);
    }, 2400);

    const winsList = [
      {
        lot: '2024 PORSCHE 911 GT3 RS',
        amount: '$184,500',
        auction: 'Copart Dallas East',
        saved: '$22,400',
      },
      {
        lot: '2025 BMW M4 COMPETITION',
        amount: '$68,200',
        auction: 'IAAI Atlanta South',
        saved: '$11,800',
      },
      {
        lot: '2023 MERCEDES-AMG G63',
        amount: '$142,000',
        auction: 'Manheim Pennsylvania',
        saved: '$19,500',
      },
      {
        lot: '2024 AUDI RS6 AVANT',
        amount: '$94,000',
        auction: 'Copart Chicago North',
        saved: '$14,200',
      },
    ];

    let winIdx = 0;
    const winInterval = setInterval(() => {
      winIdx = (winIdx + 1) % winsList.length;
      setActiveWinNotification(winsList[winIdx]);
    }, 4500);

    return () => {
      clearInterval(interval);
      clearInterval(winInterval);
    };
  }, []);

  return (
    <section
      id="hero"
      className="bg-grid-pattern relative flex min-h-[calc(100vh-100px)] w-full items-center overflow-hidden py-8"
    >
      {/* Background Soft Gradient Orbs */}
      <div className="animate-pulse-glow pointer-events-none absolute left-10 top-1/4 h-96 w-96 rounded-full bg-blue-400/15 blur-3xl" />
      <div className="animate-pulse-glow pointer-events-none absolute right-10 top-1/3 h-[500px] w-[500px] rounded-full bg-amber-400/15 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Column: Copy & CTAs */}
          <div className="flex flex-col items-start space-y-8 lg:col-span-7">
            {/* Top Badge Pill */}
            <div className="glass-panel-blue font-grotesk inline-flex items-center gap-2.5 rounded-full border border-blue-300 px-4 py-2 text-xs font-semibold text-blue-900 shadow-sm">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-gold"></span>
              </span>
              <Sparkles className="h-3.5 w-3.5 text-gold" />
              <span>AWWWARDS 2026 DESIGN OF THE YEAR SELECTION</span>
              <span className="mx-1 h-3 w-px bg-blue-300" />
              <span className="font-bold text-amber-700">NEXT-GEN AUTO BIDDING</span>
            </div>

            {/* Giant Title */}
            <h1 className="font-grotesk text-4xl font-extrabold leading-[1.08] tracking-tight text-textPrimary sm:text-6xl lg:text-7xl">
              Win More Vehicles. <br />
              <span className="shimmer-text">Spend Less Time.</span>
            </h1>

            {/* Subheadline */}
            <p className="font-jakarta max-w-2xl text-lg leading-relaxed text-textSecondary sm:text-xl">
              JXbidding automates your entire auto auction process. Set your max bids and let our
              engine secure your inventory automatically across major US platforms.
            </p>
            {/* CTA Group */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <MagneticButton href="/login" variant="primary" className="px-2 py-1 text-base">
                <span>Explore Platform</span>
                <ArrowRight className="ml-1 h-5 w-5" />
              </MagneticButton>

              <MagneticButton href="#ecosystem" variant="glass" className="px-2 py-1 text-base">
                <Play className="mr-1 h-4 w-4 fill-gold text-gold" />
                <span>Download Ecosystem</span>
              </MagneticButton>
            </div>

            {/* Live Real-Time Bidding Ticker Card */}
            <div className="glass-panel-light mt-4 flex w-full items-center justify-between gap-4 rounded-2xl border border-border p-4 shadow-md">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 text-amber-700">
                  <TrendingUp className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-jakarta text-xs font-medium uppercase tracking-wider text-textSecondary">
                    Automated Bids Executed
                  </div>
                  <div className="font-grotesk text-2xl font-extrabold tracking-tight text-textPrimary">
                    {liveBidCount.toLocaleString()}{' '}
                    <span className="text-xs font-semibold text-gold">+14 today</span>
                  </div>
                </div>
              </div>

              {/* Dynamic Win Notification Bubble */}
              <div className="hidden flex-col items-end border-l border-border pl-4 sm:flex">
                <div className="font-jakarta flex items-center gap-1.5 text-xs font-semibold text-gold">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>JUST WON IN REAL-TIME</span>
                </div>
                <div className="font-grotesk text-xs font-bold text-textPrimary">
                  {activeWinNotification.lot}
                </div>
                <div className="font-jakarta text-[11px] text-textSecondary">
                  Saved <span className="font-bold text-gold">{activeWinNotification.saved}</span>{' '}
                  at {activeWinNotification.auction}
                </div>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid w-full grid-cols-3 gap-6 border-t border-border/80 pt-4">
              <div>
                <div className="font-grotesk text-2xl font-extrabold text-textPrimary">
                  &lt; 8ms
                </div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Bidding Latency
                </div>
              </div>
              <div>
                <div className="font-grotesk text-2xl font-extrabold text-gold">100%</div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Policy Compliance
                </div>
              </div>
              <div>
                <div className="font-grotesk text-2xl font-extrabold text-gold">AES-256</div>
                <div className="font-jakarta text-xs font-medium text-textSecondary">
                  Bank Encryption
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Auction execution status */}
          <div className="relative flex items-center justify-center lg:col-span-5">
            <div className="absolute inset-0 -z-10 rounded-3xl bg-gradient-to-tr from-gold/10 via-gold/10 to-transparent blur-2xl" />

            <div className="glass-panel-light w-full space-y-6 rounded-3xl border border-border/90 p-6 shadow-2xl sm:p-8">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/10 text-gold">
                    <Activity className="h-6 w-6 animate-pulse" />
                  </div>
                  <div>
                    <div className="font-grotesk text-base font-bold text-textPrimary">
                      Live Bid Engine
                    </div>
                    <div className="font-jakarta text-xs text-textSecondary">
                      Copart Dallas East
                    </div>
                  </div>
                </div>
                <span className="font-jakarta flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> LIVE
                </span>
              </div>

              <div className="rounded-2xl bg-textPrimary p-5 font-mono text-slate-100 shadow-inner">
                <div className="flex items-center justify-between border-b border-slate-700 pb-3 text-xs">
                  <span className="text-slate-400">LOT #491028</span>
                  <span className="font-bold text-emerald-400">EXECUTING</span>
                </div>
                <div className="pt-5">
                  <div className="font-grotesk text-xl font-bold text-white">
                    2024 Ford F-150 Raptor
                  </div>
                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <div className="text-xs text-slate-400">Current bid</div>
                      <div className="font-grotesk text-3xl font-extrabold text-amber-400">
                        $42,100
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-slate-400">Bid limit</div>
                      <div className="text-lg font-bold text-white">$46,500</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="glass-panel-amber flex items-center gap-2.5 rounded-xl px-3.5 py-3">
                  <Zap className="h-4 w-4 text-gold" />
                  <div>
                    <div className="font-jakarta text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      Auto-Sniper
                    </div>
                    <div className="font-grotesk text-xs font-bold text-textPrimary">
                      Active Execution
                    </div>
                  </div>
                </div>
                <div className="glass-panel-blue flex items-center gap-2.5 rounded-xl px-3.5 py-3">
                  <ShieldCheck className="h-4 w-4 text-gold" />
                  <div>
                    <div className="font-jakarta text-[10px] font-bold uppercase tracking-wider text-blue-800">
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
