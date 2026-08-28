'use client';

import React from 'react';
import { ShieldCheck, Cpu, Zap, Lock, Globe, Server, CheckCircle2 } from 'lucide-react';

const AUCTION_PARTNERS = [
  { name: 'Copart Auto Auctions', icon: Zap, highlight: 'Direct WebSocket Integration' },
  { name: 'IAAI Insurance Auto', icon: ShieldCheck, highlight: 'Zero-Latency Bidding' },
  { name: 'Manheim Auctions', icon: Cpu, highlight: 'Enterprise API Proxy' },
  { name: 'Adesa Auto Bidding', icon: Lock, highlight: 'Automated Proxy Bids' },
  { name: 'AutoIMS Network', icon: Globe, highlight: 'Multi-State Fleet Access' },
  { name: 'ACV Auctions', icon: Server, highlight: 'Live Inspection Parsing' },
];

export function Marquee() {
  return (
    <div className="w-full select-none overflow-hidden border-y border-slate-200/80 bg-white/60 py-6 backdrop-blur-md">
      <div className="animate-marquee flex items-center gap-12 whitespace-nowrap">
        {[...AUCTION_PARTNERS, ...AUCTION_PARTNERS, ...AUCTION_PARTNERS].map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={idx}
              className="group flex cursor-pointer items-center gap-3 rounded-full border border-slate-200/90 bg-slate-100/80 px-5 py-2.5 text-slate-800 transition-all hover:border-blue-400 hover:bg-white hover:shadow-sm"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-50 text-blue-600 transition-colors group-hover:bg-amber-50 group-hover:text-amber-600">
                <Icon className="h-4 w-4" />
              </div>
              <span className="font-grotesk text-sm font-semibold tracking-tight text-slate-900">
                {item.name}
              </span>
              <span className="font-jakarta rounded-full bg-slate-200/60 px-2 py-0.5 text-[11px] font-medium text-slate-500 transition-colors group-hover:bg-blue-100 group-hover:text-blue-700">
                {item.highlight}
              </span>
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
