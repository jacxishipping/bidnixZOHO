"use client";

import React from "react";

const SECURITY_CONTROLS = [
  {
    control: "Credential storage",
    spec: "AES-256-GCM",
    detail:
      "Buyer cookies, tokens, and credentials are encrypted at rest and omitted from API responses.",
  },
  {
    control: "Live session proxy",
    spec: "Server-isolated",
    detail:
      "Upstream auction sessions stay bound to backend proxy contexts rather than leaking across clients.",
  },
  {
    control: "Identity and roles",
    spec: "RBAC + TOTP MFA",
    detail:
      "Admin, dealer, broker, and customer accounts enforce strict route boundaries and session revocation.",
  },
  {
    control: "Transport and headers",
    spec: "HSTS + CSP",
    detail:
      "HttpOnly auth cookies, HTTPS-only production CSP directives, and per-route request throttling.",
  },
];

export function SecuritySection() {
  return (
    <section id="security" className="bg-background py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl space-y-3">
          <h2 className="font-grotesk text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-textPrimary sm:text-4xl">
            Institutional security for buyer credentials
          </h2>
          <p className="text-base leading-6 text-textSecondary">
            Buyer accounts represent real purchasing power.{" "}
            <span translate="no">Bidnix</span> isolates auction sessions,
            encrypts stored secrets, and logs every desk approval.
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
          <div className="divide-y divide-border">
            {SECURITY_CONTROLS.map((row) => (
              <div
                key={row.control}
                className="grid grid-cols-1 gap-2 px-6 py-4 md:grid-cols-[200px_140px_minmax(0,1fr)] md:items-center md:gap-6"
              >
                <span className="text-sm font-medium text-textPrimary">
                  {row.control}
                </span>
                <span className="w-fit rounded-md border border-border bg-background px-2 py-0.5 font-mono text-xs text-goldText">
                  {row.spec}
                </span>
                <p className="text-sm leading-6 text-textSecondary">
                  {row.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
