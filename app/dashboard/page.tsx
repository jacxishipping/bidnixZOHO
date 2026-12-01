"use client";

import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CarFront,
  CheckSquare,
  FileText,
  Gavel,
  Key,
  Search,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useGet } from "@/hooks/useApi";
import { useAuthStore } from "@/store/auth-store";

type DashboardResponse = {
  overview: {
    totalDealers: number;
    totalBrokers: number;
    bidsToday: number;
    winsToday: number;
  };
  charts: {
    bidsOverTime: Array<{ date: string; bids: number }>;
    winsVsLosses: {
      wins: number;
      losses: number;
    };
  };
};

type BrokerGrantOverview = {
  activeGrantsCount: number;
  customersWithGrants: number;
  accountsShared: number;
  suspendedGrantsCount: number;
  revokedGrantsCount: number;
};

const adminStatHrefs = ["/dealers", "/brokers", "/bids", "/bids"];
const brokerStatHrefs = [
  "/auction-accounts",
  "/customers",
  "/bids",
  "/auction-accounts/assignments",
];

const dashboardActions = {
  admin: [
    { label: "Add dealer", href: "/dealers", icon: Building2 },
    { label: "Add broker", href: "/brokers", icon: UserPlus },
    { label: "Review verifications", href: "/operations", icon: CheckSquare },
    { label: "Manage invoices", href: "/invoices", icon: FileText },
  ],
  dealer: [
    { label: "Manage brokers", href: "/brokers", icon: Users },
    { label: "Manage customers", href: "/customers", icon: Users },
    {
      label: "Account assignments",
      href: "/auction-accounts/assignments",
      icon: Key,
    },
    { label: "Review invoices", href: "/invoices", icon: FileText },
  ],
  broker: [
    {
      label: "Manage assignments",
      href: "/auction-accounts/assignments",
      icon: Key,
    },
    { label: "View customers", href: "/customers", icon: Users },
    { label: "Review bids", href: "/bids", icon: Gavel },
    { label: "Search vehicles", href: "/vehicle-search", icon: Search },
  ],
  customer: [
    { label: "Browse vehicles", href: "/vehicle-search", icon: Search },
    { label: "Open watchlist", href: "/watchlist", icon: CarFront },
    { label: "Review my bids", href: "/my-bids", icon: Gavel },
    { label: "View purchases", href: "/my-purchases", icon: FileText },
  ],
};

const formatCount = (value: number) =>
  new Intl.NumberFormat("en-US").format(value);

const DashboardSkeleton = () => (
  <section className="space-y-6">
    <div className="space-y-2">
      <div className="h-7 w-56 rounded-md bg-surfaceRaised" />
      <div className="h-4 w-80 max-w-full rounded-md bg-surfaceRaised" />
    </div>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <Card key={index} className="space-y-3 p-5">
          <div className="h-3.5 w-24 rounded bg-surfaceRaised" />
          <div className="h-8 w-20 rounded bg-surfaceRaised" />
          <div className="h-3 w-28 rounded bg-surfaceRaised" />
        </Card>
      ))}
    </div>

    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="h-80 xl:col-span-2" />
      <Card className="h-80" />
    </div>
  </section>
);

function getDashboardCopy(role: string | undefined) {
  if (role === "dealer") {
    return {
      title: "Dealership overview",
      description:
        "Owned dealerships, active broker network, and daily auction outcomes",
      stats: [
        { label: "Dealerships", note: "Owned accounts" },
        { label: "Network brokers", note: "Active seats" },
        { label: "Bids today", note: "Submitted today" },
        { label: "Wins today", note: "Confirmed wins" },
      ],
    };
  }

  if (role === "broker") {
    return {
      title: "Broker desk overview",
      description:
        "Shared buyer accounts, customer grants, and daily bidding volume",
      stats: [
        { label: "Accounts shared", note: "Connected buyer accounts" },
        { label: "Customers assigned", note: "Active customer grants" },
        { label: "Bids today", note: "Submitted today" },
        { label: "Active grants", note: "Live assignments" },
      ],
    };
  }

  if (role === "customer") {
    return {
      title: "Buyer overview",
      description: "Assigned dealer desks and today’s bidding outcomes",
      stats: [
        { label: "Assigned dealers", note: "Authorized scope" },
        { label: "Dealer brokers", note: "Active desk" },
        { label: "Bids today", note: "Submitted today" },
        { label: "Wins today", note: "Confirmed wins" },
      ],
    };
  }

  return {
    title: "Operations overview",
    description:
      "Dealer network activity, broker seats, and daily auction outcomes",
    stats: [
      { label: "Dealers", note: "Active tenants" },
      { label: "Brokers", note: "Active desks" },
      { label: "Bids today", note: "Submitted today" },
      { label: "Wins today", note: "Confirmed wins" },
    ],
  };
}

export default function HomePage() {
  const userRole = useAuthStore((state) => state.user?.role);
  const isBroker = userRole === "broker";
  const { data, loading, error } = useGet<DashboardResponse>(
    "/analytics/dashboard",
  );
  const { data: grantData } = useGet<BrokerGrantOverview>(
    isBroker ? "/analytics/broker-overview" : "",
  );

  if (loading) {
    return (
      <AppShell>
        <DashboardSkeleton />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <Card className="space-y-4 p-6">
          <h1 className="text-xl font-medium text-textPrimary">
            Unable to load overview
          </h1>
          <p className="text-sm text-textSecondary">{error}</p>
          <Button onClick={() => window.location.reload()} className="w-fit">
            Retry
          </Button>
        </Card>
      </AppShell>
    );
  }

  const overview = data?.overview ?? {
    totalDealers: 0,
    totalBrokers: 0,
    bidsToday: 0,
    winsToday: 0,
  };

  const dashboardCopy = getDashboardCopy(userRole);
  const statHrefs = isBroker ? brokerStatHrefs : adminStatHrefs;

  const statValues = isBroker
    ? [
        grantData?.accountsShared ?? 0,
        grantData?.customersWithGrants ?? 0,
        overview.bidsToday,
        grantData?.activeGrantsCount ?? 0,
      ]
    : [
        overview.totalDealers,
        overview.totalBrokers,
        overview.bidsToday,
        overview.winsToday,
      ];

  const statItems = dashboardCopy.stats.map((s, i) => ({
    label: s.label,
    value: statValues[i],
    note: s.note,
    href: statHrefs[i],
  }));

  const bidsOverTime = (data?.charts.bidsOverTime ?? []).map((point) => ({
    time: new Date(point.date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    bids: point.bids,
  }));

  const winsCount = data?.charts.winsVsLosses.wins ?? 0;
  const lossesCount = data?.charts.winsVsLosses.losses ?? 0;
  const totalResolved = winsCount + lossesCount;
  const winRatePct =
    totalResolved > 0 ? Math.round((winsCount / totalResolved) * 100) : 0;

  const quickActions =
    dashboardActions[userRole ?? "admin"] ?? dashboardActions.admin;

  return (
    <AppShell>
      <section className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <h1 className="font-grotesk text-2xl font-medium tracking-[-0.02em] text-textPrimary sm:text-[28px]">
              {dashboardCopy.title}
            </h1>
            <p className="text-sm text-textSecondary">
              {dashboardCopy.description}
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-textSecondary">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-emerald-600"
            />
            <span>Live workspace</span>
          </div>
        </div>

        {/* Compact Stat Row (numbers, labels, context only) */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statItems.map((stat) => (
            <Link
              key={stat.label}
              href={stat.href}
              className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25"
            >
              <Card className="h-full p-5 transition-colors duration-150 group-hover:border-textPrimary/25 group-hover:bg-card">
                <p className="text-xs font-normal text-textSecondary">
                  {stat.label}
                </p>
                <p className="mt-2 font-grotesk text-[30px] font-medium leading-none tabular-nums text-textPrimary">
                  {formatCount(stat.value)}
                </p>
                <p className="mt-2.5 text-xs text-textMuted">{stat.note}</p>
              </Card>
            </Link>
          ))}
        </div>

        {/* Main Chart (2/3) + Compact Outcomes Breakdown Rail (1/3) */}
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="p-5 xl:col-span-2">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <div>
                <h2 className="text-sm font-medium text-textPrimary">
                  Bids over time
                </h2>
                <p className="mt-0.5 text-xs text-textMuted">
                  Daily bid submissions across lanes
                </p>
              </div>
              <span className="font-mono text-xs text-textMuted">
                Last 14 days
              </span>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={bidsOverTime}
                  margin={{ top: 6, right: 8, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="bidnixBidsFill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="#a8841a"
                        stopOpacity={0.18}
                      />
                      <stop offset="100%" stopColor="#a8841a" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="hsl(var(--border))"
                    strokeDasharray="2 3"
                  />
                  <XAxis
                    dataKey="time"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "hsl(var(--text-muted))", fontSize: 11 }}
                    dy={6}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    tick={{ fill: "hsl(var(--text-muted))", fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      borderColor: "hsl(var(--border))",
                      borderRadius: "8px",
                      fontSize: "12px",
                      boxShadow: "0 8px 24px rgba(24, 24, 23, 0.08)",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="bids"
                    stroke="#a8841a"
                    strokeWidth={2}
                    fill="url(#bidnixBidsFill)"
                    dot={false}
                    activeDot={{
                      r: 4,
                      fill: "#a8841a",
                      stroke: "#ffffff",
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="flex flex-col justify-between p-5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-medium text-textPrimary">
                  Auction outcomes
                </h2>
                <span className="font-mono text-xs text-textMuted">
                  All time
                </span>
              </div>

              <div className="mt-5">
                <p className="font-grotesk text-[32px] font-medium leading-none tabular-nums text-textPrimary">
                  {winRatePct}%
                </p>
                <p className="mt-1.5 text-xs text-textSecondary">
                  Win rate across {formatCount(totalResolved)} resolved bids
                </p>
              </div>

              {/* Single Proportional Bar */}
              <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-surfaceRaised">
                <div
                  className="h-full rounded-full bg-gold transition-[width] duration-300"
                  style={{ width: `${winRatePct}%` }}
                />
              </div>
            </div>

            <div className="mt-6 divide-y divide-border border-t border-border text-sm">
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-textSecondary">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-gold"
                  />
                  Won lots
                </span>
                <span className="font-mono font-medium tabular-nums text-textPrimary">
                  {formatCount(winsCount)}
                </span>
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="inline-flex items-center gap-2 text-textSecondary">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-border"
                  />
                  Outbid or lost
                </span>
                <span className="font-mono font-medium tabular-nums text-textSecondary">
                  {formatCount(lossesCount)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-3">
                <span className="text-textMuted">Total resolved</span>
                <span className="font-mono font-medium tabular-nums text-textPrimary">
                  {formatCount(totalResolved)}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* Broker: Grant Health */}
        {isBroker && grantData ? (
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-textPrimary">
                Grant health
              </h2>
              <Link
                href="/auction-accounts/assignments"
                className="inline-flex items-center gap-1 text-xs font-medium text-goldText hover:text-textPrimary"
              >
                <span>Manage assignments</span>
                <ArrowRight size={13} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-background p-4">
                <p className="text-xs text-textSecondary">Active grants</p>
                <p className="mt-1.5 font-grotesk text-2xl font-medium tabular-nums text-emerald-800">
                  {formatCount(grantData.activeGrantsCount)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-4">
                <p className="text-xs text-textSecondary">Suspended</p>
                <p className="mt-1.5 font-grotesk text-2xl font-medium tabular-nums text-goldText">
                  {formatCount(grantData.suspendedGrantsCount)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-background p-4">
                <p className="text-xs text-textSecondary">Revoked</p>
                <p className="mt-1.5 font-grotesk text-2xl font-medium tabular-nums text-red-700">
                  {formatCount(grantData.revokedGrantsCount)}
                </p>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Admin/Dealer: Decisions Queue */}
        {userRole === "admin" || userRole === "dealer" ? (
          <Card className="p-5">
            <h2 className="mb-4 text-sm font-medium text-textPrimary">
              Decisions queue
            </h2>
            <div className="grid overflow-hidden rounded-lg border border-border sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: "Pending verifications",
                  description: "Accounts awaiting approval",
                  href: "/operations",
                },
                {
                  label: "Overdue invoices",
                  description: "Invoices past due date",
                  href: "/invoices",
                },
                {
                  label: "Active bids",
                  description: "Bids still in auction",
                  href: "/bids",
                },
                {
                  label: "Recent losses",
                  description: "Outbid lots to review",
                  href: "/bids",
                },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="group border-b border-border bg-background/50 p-4 transition-colors duration-150 hover:bg-surfaceRaised/70 xl:border-b-0 xl:border-r xl:last:border-r-0 sm:[&:nth-child(odd)]:border-r"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-textPrimary">
                        {item.label}
                      </p>
                      <p className="text-xs text-textSecondary">
                        {item.description}
                      </p>
                    </div>
                    <ArrowRight
                      size={15}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-textMuted transition-colors group-hover:text-textPrimary"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Customer Account Links */}
        {userRole === "customer" ? (
          <Card className="p-5">
            <h2 className="mb-4 text-sm font-medium text-textPrimary">
              My account
            </h2>
            <div className="grid overflow-hidden rounded-lg border border-border sm:grid-cols-3">
              {[
                {
                  label: "My bids",
                  description: "Active and past bid requests",
                  href: "/my-bids",
                },
                {
                  label: "My purchases",
                  description: "Purchased vehicles and invoices",
                  href: "/my-purchases",
                },
                {
                  label: "My watchlist",
                  description: "Tracked auction lots",
                  href: "/watchlist",
                },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="group border-b border-border bg-background/50 p-4 transition-colors duration-150 hover:bg-surfaceRaised/70 sm:border-b-0 sm:border-r sm:last:border-r-0"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-textPrimary">
                        {item.label}
                      </p>
                      <p className="text-xs text-textSecondary">
                        {item.description}
                      </p>
                    </div>
                    <ArrowRight
                      size={15}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-textMuted transition-colors group-hover:text-textPrimary"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Quick Actions */}
        <Card className="p-5">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium text-textPrimary">
              Quick actions
            </h2>
            <span className="font-mono text-xs text-textMuted">
              {quickActions.length} shortcuts
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.label}
                  href={action.href}
                  className="inline-flex h-10 items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-sm font-normal text-textPrimary transition-colors duration-150 hover:bg-surfaceRaised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary/25"
                >
                  <Icon
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="shrink-0 text-textMuted"
                  />
                  <span className="truncate">{action.label}</span>
                </Link>
              );
            })}
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
