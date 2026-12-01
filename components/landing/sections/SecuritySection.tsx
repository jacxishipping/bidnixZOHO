"use client";

import React from "react";
import { ShieldCheck, Lock, Key, EyeOff, Server } from "lucide-react";
import { Shield3D } from "../fx/Shield3D";

const SECURITY_CARDS = [
  {
    icon: Lock,
    title: "AES-256 Encrypted Credentials",
    description:
      "All auction buyer cookies, tokens, and credentials are encrypted at rest and never exposed in plaintext responses.",
    badge: "AES-256-GCM",
  },
  {
    icon: Server,
    title: "Isolated Proxy Routing",
    description:
      "Each auction account operates inside its own dedicated proxy configuration to prevent cross-account session leakage.",
    badge: "Dedicated Sessions",
  },
  {
    icon: Key,
    title: "Role-Based Access & MFA",
    description:
      "Admin, dealer, broker, and customer accounts enforce strict route permissions, session revocation, and TOTP MFA.",
    badge: "RBAC + MFA",
  },
  {
    icon: EyeOff,
    title: "Audited Session Proxy",
    description:
      "Server-side session proxying keeps live auction cookies isolated on the backend rather than leaking across clients.",
    badge: "Server-Isolated",
  },
];

export function SecuritySection() {
  return (
    <section
      id="security"
      className="relative overflow-hidden border-y border-border/80 bg-card py-16 md:py-24"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-1/4 top-1/3 h-[420px] w-[420px] rounded-full bg-amber-400/10 blur-3xl"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          {/* Left Column: Security Shield Visual */}
          <div className="relative flex items-center justify-center lg:col-span-5">
            <div className="glass-panel-amber relative w-full rounded-2xl border border-amber-300/80 p-6 shadow-card">
              <Shield3D />

              <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-card p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-goldText">
                    <ShieldCheck aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-grotesk text-xs font-bold text-textPrimary">
                      Hardened Auth &amp; CSP
                    </div>
                    <div className="font-jakarta text-[11px] text-textSecondary">
                      HttpOnly cookies, HSTS, rate limits
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
                  ACTIVE
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Security Copy */}
          <div className="space-y-7 lg:col-span-7">
            <div className="space-y-3">
              <h2 className="font-grotesk text-balance text-3xl font-bold tracking-tight text-textPrimary sm:text-5xl">
                Built for Institutional Auction Security
              </h2>
              <p className="font-jakarta text-base leading-relaxed text-textSecondary sm:text-lg">
                Your buyer credentials represent real purchasing power.{" "}
                <span translate="no" className="font-semibold text-textPrimary">
                  Bidnix
                </span>{" "}
                isolates auction sessions, encrypts stored secrets, and audits
                every desk approval.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
              {SECURITY_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.title}
                    className="group rounded-2xl border border-border bg-background p-5 transition-colors hover:border-textPrimary/25 hover:bg-card"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-goldText">
                        <Icon aria-hidden="true" className="h-5 w-5" />
                      </div>
                      <span className="rounded-md bg-border px-2 py-0.5 font-mono text-[11px] font-semibold text-textPrimary">
                        {card.badge}
                      </span>
                    </div>
                    <h3 className="font-grotesk mb-1 text-base font-bold text-textPrimary">
                      {card.title}
                    </h3>
                    <p className="font-jakarta text-xs leading-relaxed text-textSecondary">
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
