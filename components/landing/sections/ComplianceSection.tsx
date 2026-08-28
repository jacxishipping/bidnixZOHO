'use client';

import React from 'react';
import { Scale, FileCheck2, ShieldCheck, CheckCircle2, Lock, Flag } from 'lucide-react';
import { MagneticButton } from '../ui/MagneticButton';

export function ComplianceSection() {
  return (
    <section id="compliance" className="bg-grid-pattern relative overflow-hidden py-24">
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="glass-panel-light space-y-10 rounded-3xl border border-slate-200/90 p-8 shadow-xl sm:p-12">
          {/* Header */}
          <div className="max-w-3xl space-y-4">
            <div className="font-grotesk inline-flex items-center gap-2 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white">
              <Scale className="h-3.5 w-3.5 text-amber-400" />
              <span>Institutional Governance & Policy Adherence</span>
            </div>
            <h2 className="font-grotesk text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl lg:text-5xl">
              Strict Policy Compliance & <br />
              Respect for USA Auction Terms.
            </h2>
            <p className="font-jakarta text-base leading-relaxed text-slate-600 sm:text-lg">
              We respect the rules. Fair bidding, strict rate limiting, zero malicious scraping, and
              absolute user privacy are embedded into our core engine.
            </p>
          </div>

          {/* 3 Pillar Columns */}
          <div className="grid grid-cols-1 gap-8 border-t border-slate-200/80 pt-8 md:grid-cols-3">
            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 font-bold text-blue-700">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-slate-900">
                Official Buyer Policy Compliance
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-slate-600">
                Our automated bidding actions strictly adhere to official buyer registration rules,
                bid increment schedules, and buyer fee policies set forth by Copart, IAAI, and
                Manheim.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 font-bold text-amber-700">
                <Flag className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-slate-900">
                Fair Play Rate Limiting
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-slate-600">
                JXbidding enforces strict request throttling and queueing to avoid overloading
                auction servers, maintaining a seamless ecosystem for all licensed buyers.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 font-bold text-emerald-700">
                <Lock className="h-5 w-5" />
              </div>
              <h3 className="font-grotesk text-xl font-bold text-slate-900">
                Absolute User Privacy
              </h3>
              <p className="font-jakarta text-sm leading-relaxed text-slate-600">
                We never monetize, share, or analyze your bidding strategy or financial data. Your
                bid limits and target lots remain 100% confidential and encrypted.
              </p>
            </div>
          </div>

          {/* Verified Badges Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-100/80 p-5">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-blue-600" />
              <span className="font-grotesk text-sm font-bold text-slate-900">
                Verified USA Auto Auction Integration Standard
              </span>
            </div>
            <div className="font-jakarta flex items-center gap-6 text-xs font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 100% Legal Safeguards
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Zero Scraping Abuse
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> AES-256 Confidentiality
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
