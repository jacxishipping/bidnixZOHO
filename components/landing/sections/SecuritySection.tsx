'use client';

import React from 'react';
import { ShieldCheck, Lock, Key, EyeOff, Server } from 'lucide-react';
import { Shield3D } from '../fx/Shield3D';

const SECURITY_CARDS = [
  {
    icon: Lock,
    title: 'AES-256 Bank-Grade Encryption',
    description:
      'All auction buyer cookies, tokens, and credentials are encrypted at rest with hardware HSM keys. Never stored in raw text.',
    badge: 'FIPS 140-2 Compliant',
  },
  {
    icon: Server,
    title: 'Isolated Proxy Grid',
    description:
      'Each auction account operates inside its own dedicated residential IP proxy sandbox to guarantee zero cross-account leakage.',
    badge: 'Multi-Region Routing',
  },
  {
    icon: Key,
    title: 'Tokenized OAuth Architecture',
    description:
      'Session tokens auto-refresh dynamically without requiring repeated manual password entries or password sharing.',
    badge: 'Zero Password Storage',
  },
  {
    icon: EyeOff,
    title: 'TLS Anti-Fingerprinting Stack',
    description:
      'Our scrapers use custom TLS client hellos and stealth browser headers that seamlessly blend in with official browser traffic.',
    badge: 'Stealth Browser Spec',
  },
];

export function SecuritySection() {
  return (
    <section
      id="security"
      className="relative overflow-hidden border-y border-slate-200/80 bg-white py-24 md:py-32"
    >
      {/* Background Radial Light Glow */}
      <div className="pointer-events-none absolute right-1/4 top-1/3 h-[500px] w-[500px] rounded-full bg-amber-400/10 blur-3xl" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Column: 3D Security Shield Visual */}
          <div className="relative flex items-center justify-center lg:col-span-5">
            <div className="glass-panel-amber relative w-full rounded-3xl border border-amber-300/80 p-6 shadow-2xl">
              <Shield3D />

              {/* Security Status Overlay Card */}
              <div className="mt-4 flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-grotesk text-xs font-bold text-slate-900">
                      100% Security Rating
                    </div>
                    <div className="font-jakarta text-[11px] text-slate-500">
                      SOC2 Type II Certified Pipeline
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-600">
                  PASSED
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Security Guarantee Copy */}
          <div className="space-y-8 lg:col-span-7">
            <div className="space-y-4">
              <div className="font-grotesk inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-800">
                <Lock className="h-3.5 w-3.5 text-emerald-600" />
                <span>Zero Trust Infrastructure</span>
              </div>
              <h2 className="font-grotesk text-3xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
                100% Trusted, Safe & <br />
                Institutional Security.
              </h2>
              <p className="font-jakarta text-base leading-relaxed text-slate-600 sm:text-lg">
                Your bidding buyer power represents millions of dollars. JXbidding is engineered
                with zero-trust architectural isolation, ensuring zero data leakage, zero stolen
                proxy sessions, and absolute operational uptime.
              </p>
            </div>

            {/* 4 Grid Cards */}
            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              {SECURITY_CARDS.map((card, idx) => {
                const Icon = card.icon;
                return (
                  <div
                    key={idx}
                    className="group rounded-2xl border border-slate-200 bg-slate-50 p-5 transition-all duration-300 hover:border-blue-400 hover:bg-white hover:shadow-md"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition-colors group-hover:bg-amber-50 group-hover:text-amber-600">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="rounded-md bg-slate-200 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500">
                        {card.badge}
                      </span>
                    </div>
                    <h3 className="font-grotesk mb-1 text-base font-bold text-slate-900">
                      {card.title}
                    </h3>
                    <p className="font-jakarta text-xs leading-relaxed text-slate-600">
                      {card.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
