'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Gavel,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Zap,
  Heart,
  CheckCircle2,
  Globe,
  ArrowUpRight,
} from 'lucide-react';
import { MagneticButton } from '../ui/MagneticButton';

export function FooterCTA() {
  const [timeLeft, setTimeLeft] = useState({ hours: 4, minutes: 28, seconds: 12 });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: 59, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: 12, minutes: 0, seconds: 0 };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <footer className="relative overflow-hidden border-t border-textPrimary bg-textPrimary pb-12 pt-24 text-white">
      {/* Dynamic Glowing Aura behind CTA */}
      <div className="pointer-events-none absolute left-1/2 top-0 h-[400px] w-[800px] -translate-x-1/2 bg-gradient-to-b from-gold/20 via-gold/10 to-transparent blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl space-y-20 px-4 sm:px-6 lg:px-8">
        {/* Massive Sprawling Final CTA Banner */}
        <div className="glass-panel-light group relative space-y-8 overflow-hidden rounded-3xl border border-textPrimary bg-textPrimary/90 p-8 text-center sm:p-14">
          <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Zap className="h-4 w-4 animate-bounce" />
            <span>Next Live Auction Block Begins In</span>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono font-bold text-white">
              {String(timeLeft.hours).padStart(2, '0')}:{String(timeLeft.minutes).padStart(2, '0')}:
              {String(timeLeft.seconds).padStart(2, '0')}
            </span>
          </div>

          <h2 className="font-grotesk text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-6xl lg:text-7xl">
            Ready to Dominate <br />
            <span className="bg-gradient-to-r from-gold via-gold to-emerald-400 bg-clip-text text-transparent">
              Auto Auctions in 2026?
            </span>
          </h2>

          <p className="font-jakarta mx-auto max-w-2xl text-base text-textSecondary sm:text-xl">
            Join thousands of dealerships and licensed brokers using JXbidding to automate wins,
            eliminate human emotion, and scale buyer operations.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
            <MagneticButton href="/login" variant="amber" className="px-4 py-2 text-lg">
              <span className="font-bold text-textPrimary">Start Winning Today</span>
              <ArrowRight className="ml-1 h-5 w-5 text-textPrimary" />
            </MagneticButton>

            <MagneticButton
              href="#hero"
              variant="outline"
              className="border-slate-700 bg-slate-800/80 px-4 py-2 text-lg text-white hover:bg-slate-700"
            >
              <span>Back to Top</span>
            </MagneticButton>
          </div>

          {/* Micro badges below CTA */}
          <div className="flex flex-wrap items-center justify-center gap-6 border-t border-textPrimary/80 pt-6 text-xs text-textSecondary">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Instant Account Setup
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Sub-10ms Guarantee
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> 24/7 Dedicated Proxy Grid
            </span>
          </div>
        </div>

        {/* Footer Navigation Columns */}
        <div className="font-jakarta grid grid-cols-1 gap-10 border-t border-textPrimary/80 pt-10 text-sm text-textSecondary md:grid-cols-12">
          {/* Brand Info */}
          <div className="space-y-4 md:col-span-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold font-bold text-white">
                <Gavel className="h-5 w-5" />
              </div>
              <span className="font-grotesk text-2xl font-extrabold tracking-tight text-white">
                JXbidding
              </span>
            </div>
            <p className="max-w-sm text-xs leading-relaxed text-textSecondary sm:text-sm">
              The world's most advanced automated bidding engine for USA auto auctions. Copart,
              IAAI, and Manheim integration built for speed and security.
            </p>
            <div className="flex items-center gap-2 font-mono text-xs text-emerald-400">
              <span className="h-2 w-2 animate-ping rounded-full bg-gold" />
              <span>All Systems Operational • 99.99% Uptime</span>
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3 md:col-span-2">
            <div className="font-grotesk text-sm font-bold uppercase tracking-wider text-white">
              Product
            </div>
            <ul className="space-y-2 text-xs">
              <li>
                <a href="#hero" className="transition-colors hover:text-blue-400">
                  Overview
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="transition-colors hover:text-blue-400">
                  Workflow Engine
                </a>
              </li>
              <li>
                <a href="#ecosystem" className="transition-colors hover:text-blue-400">
                  Desktop & Mobile
                </a>
              </li>
              <li>
                <a href="#security" className="transition-colors hover:text-blue-400">
                  Security Architecture
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3 md:col-span-2">
            <div className="font-grotesk text-sm font-bold uppercase tracking-wider text-white">
              Auctions
            </div>
            <ul className="space-y-2 text-xs">
              <li>
                <span className="text-slate-300">Copart Auto Auctions</span>
              </li>
              <li>
                <span className="text-slate-300">IAAI Insurance Auto</span>
              </li>
              <li>
                <span className="text-slate-300">Manheim Digital</span>
              </li>
              <li>
                <span className="text-slate-300">Adesa & ACV Auctions</span>
              </li>
            </ul>
          </div>

          <div className="space-y-3 md:col-span-3">
            <div className="font-grotesk text-sm font-bold uppercase tracking-wider text-white">
              Compliance
            </div>
            <p className="text-xs leading-relaxed text-textSecondary">
              Fully compliant with USA auction buyer policies. AES-256 encrypted authentication
              tokens. Zero-data-loss architecture.
            </p>
            <div className="pt-2">
              <MagneticButton href="/login" variant="primary" className="px-3 py-1.5 text-xs">
                <span>Console Portal Login</span>
                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
              </MagneticButton>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="font-jakarta flex flex-col items-center justify-between gap-4 border-t border-textPrimary pt-8 text-xs text-textSecondary sm:flex-row">
          <div>© 2026 JXbidding Platform Inc. All rights reserved. Designed for Awwwards 2026.</div>
          <div className="flex items-center gap-6">
            <a href="/login" className="hover:text-slate-300">
              Privacy Policy
            </a>
            <a href="/login" className="hover:text-slate-300">
              Terms of Service
            </a>
            <a href="/login" className="hover:text-slate-300">
              Security Audit
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
