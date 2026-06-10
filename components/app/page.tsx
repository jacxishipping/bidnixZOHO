'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CarFront,
  CheckSquare,
  FileText,
  Gavel,
  Key,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
  LineChart,
  Line,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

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

const adminStatIcons = [Users, Activity, Gavel, CarFront];
const adminStatHrefs = ['/dealers', '/brokers', '/bids', '/bids'];

const brokerStatIcons = [Key, Users, Gavel, ShieldCheck];
const brokerStatHrefs = [
  '/auction-accounts',
  '/customers',
  '/bids',
  '/auction-accounts/assignments',
];

const formatCompact = (value: number) =>
  new Intl.NumberFormat('en-US', { notation: 'compact' }).format(value);

const DashboardSkeleton = () => (
  <section className="animate-pulse space-y-6">
    <div className="space-y-2">
      <div className="h-8 w-64 rounded-md bg-border" />
      <div className="h-4 w-96 max-w-full rounded-md bg-border" />
    </div>

    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <Card key={index} className="space-y-3 p-4 sm:p-5">
          <div className="h-4 w-24 rounded-md bg-border" />
          <div className="h-8 w-32 rounded-md bg-border" />
        </Card>
      ))}
    </div>

    <div className="grid gap-6 xl:grid-cols-3">
      <Card className="h-80 xl:col-span-2" />
      <Card className="h-80" />
    </div>
  </section>
);

function getDashboardCopy(role: string | undefined) {
  if (role === 'dealer') {
    return {
      title: 'Dealership Overview',
      description:
        'Monitor the performance of your owned dealerships, broker network, and bidding outcomes in real time.',
      stats: [
        { label: 'My Dealerships', delta: 'Owned' },
        { label: 'Network Brokers', delta: 'Active' },
        { label: 'Bids Today', delta: 'Today' },
        { label: 'Wins Today', delta: 'Today' },
      ],
    };
  }

  if (role === 'broker') {
    return {
      title: 'Account Sharing Overview',
      description:
        'Monitor active account grants, customer assignments, and bidding velocity across your shared auction accounts.',
      stats: [
        { label: 'Accounts Shared', delta: 'Active' },
        { label: 'Customers Assigned', delta: 'Active' },
        { label: 'Bids Today', delta: 'Today' },
        { label: 'Active Grants', delta: 'Live' },
      ],
    };
  }

  if (role === 'customer') {
    return {
      title: 'Customer Overview',
      description:
        'See the bidding activity and auction outcomes available to your customer account.',
      stats: [
        { label: 'Assigned Dealers', delta: 'Scope' },
        { label: 'Dealer Brokers', delta: 'Network' },
        { label: 'Bids Today', delta: 'Today' },
        { label: 'Wins Today', delta: 'Today' },
      ],
    };
  }

  return {
    title: 'Account Sharing Overview',
    description:
      'Monitor customer activity, active auction accounts, and bidding velocity in real time.',
    stats: [
      { label: 'Total Dealers', delta: 'Live' },
      { label: 'Total Brokers', delta: 'Live' },
      { label: 'Bids Today', delta: 'Today' },
      { label: 'Wins Today', delta: 'Today' },
    ],
  };
}

export default function HomePage() {
  const userRole = useAuthStore((state) => state.user?.role);
  const isBroker = userRole === 'broker';
  const { data, loading, error } = useGet<DashboardResponse>('/analytics/dashboard');
  const { data: grantData } = useGet<BrokerGrantOverview>(
    isBroker ? '/analytics/broker-overview' : '',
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
          <h1 className="text-xl font-semibold">Unable to load dashboard</h1>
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

  // Build stat items: broker gets grant-centric stats, others get analytics stats
  const statIcons = isBroker ? brokerStatIcons : adminStatIcons;
  const statHrefs = isBroker ? brokerStatHrefs : adminStatHrefs;

  const statValues = isBroker
    ? [
        grantData?.accountsShared ?? 0,
        grantData?.customersWithGrants ?? 0,
        overview.bidsToday,
        grantData?.activeGrantsCount ?? 0,
      ]
    : [overview.totalDealers, overview.totalBrokers, overview.bidsToday, overview.winsToday];

  const statItems = dashboardCopy.stats.map((s, i) => ({
    label: s.label,
    value: statValues[i],
    delta: s.delta,
  }));

  const bidsOverTime = (data?.charts.bidsOverTime ?? []).map((point) => ({
    time: new Date(point.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    bids: point.bids,
  }));

  const winsVsLosses = [
    {
      label: 'Outcomes',
      wins: data?.charts.winsVsLosses.wins ?? 0,
      losses: data?.charts.winsVsLosses.losses ?? 0,
    },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{dashboardCopy.title}</h1>
          <p className="text-sm text-textSecondary">{dashboardCopy.description}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statItems.map((stat, index) => {
            const Icon = statIcons[index];
            const href = statHrefs[index];
            return (
              <Card key={stat.label} className="space-y-3 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-textSecondary">{stat.label}</span>
                  <div className="rounded-lg bg-background p-2 text-textSecondary">
                    <Icon size={16} />
                  </div>
                </div>
                <div className="flex items-end justify-between gap-3">
                  <p className="text-2xl font-semibold tracking-tight">
                    {formatCompact(stat.value)}
                  </p>
                  <Badge className="border-gold/30 bg-gold/10 text-gold">{stat.delta}</Badge>
                </div>
                <Link href={href}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-full gap-1 text-xs text-textSecondary hover:text-textPrimary"
                  >
                    View <ArrowRight size={12} />
                  </Button>
                </Link>
              </Card>
            );
          })}
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="p-4 sm:p-5 xl:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Bids Over Time</h2>
              <Badge className="border-gold/30 bg-gold/10 text-gold">Last 14 Days</Badge>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={bidsOverTime}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="time" stroke="hsl(var(--text-secondary))" />
                  <YAxis stroke="hsl(var(--text-secondary))" />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="bids"
                    stroke="hsl(var(--gold))"
                    strokeWidth={3}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Wins vs Losses</h2>
              <Badge tone="muted">All Time</Badge>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={winsVsLosses}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" stroke="hsl(var(--text-secondary))" />
                  <YAxis stroke="hsl(var(--text-secondary))" />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="wins" fill="hsl(var(--gold))" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="losses" fill="hsl(var(--text-secondary))" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        {/* Broker: Grant Health Panel */}
        {isBroker && grantData ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <ShieldCheck size={18} className="text-gold" />
              <h2 className="text-base font-semibold">Grant Health</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg bg-emerald-500/10 p-4">
                <p className="text-xs text-textSecondary">Active Grants</p>
                <p className="text-2xl font-semibold text-emerald-400">
                  {grantData.activeGrantsCount}
                </p>
              </div>
              <div className="rounded-lg bg-amber-500/10 p-4">
                <p className="text-xs text-textSecondary">Suspended</p>
                <p className="text-2xl font-semibold text-amber-400">
                  {grantData.suspendedGrantsCount}
                </p>
              </div>
              <div className="rounded-lg bg-rose-500/10 p-4">
                <p className="text-xs text-textSecondary">Revoked</p>
                <p className="text-2xl font-semibold text-rose-400">
                  {grantData.revokedGrantsCount}
                </p>
              </div>
            </div>
            <div className="mt-3">
              <Link href="/auction-accounts/assignments">
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1 text-xs text-textSecondary hover:text-textPrimary"
                >
                  Manage Assignments <ArrowRight size={12} />
                </Button>
              </Link>
            </div>
          </Card>
        ) : null}

        {/* Admin/Dealer: Decisions Queue */}
        {userRole === 'admin' || userRole === 'dealer' ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <CheckSquare size={18} className="text-gold" />
              <h2 className="text-base font-semibold">Decisions Queue</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: 'Pending Verifications',
                  description: 'Accounts awaiting approval',
                  href: '/operations',
                },
                {
                  label: 'Overdue Invoices',
                  description: 'Invoices past due date',
                  href: '/invoices',
                },
                { label: 'Active Bids', description: 'Bids still in auction', href: '/bids' },
                { label: 'Recent Losses', description: 'Outbid lots to review', href: '/bids' },
              ].map((item) => (
                <Link key={item.label} href={item.href}>
                  <Card className="cursor-pointer space-y-1 p-4 transition-colors hover:border-gold/50">
                    <p className="text-sm font-semibold text-textPrimary">{item.label}</p>
                    <p className="text-xs text-textSecondary">{item.description}</p>
                    <ArrowRight size={14} className="mt-2 text-gold" />
                  </Card>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Quick Actions */}
        {userRole === 'customer' ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-2">
              <FileText size={18} className="text-gold" />
              <h2 className="text-base font-semibold">My Account</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: 'My Bids',
                  description: 'View your active and past bids',
                  href: '/my-bids',
                },
                {
                  label: 'My Purchases',
                  description: 'Review purchased vehicles and invoices',
                  href: '/my-purchases',
                },
                {
                  label: 'My Watchlist',
                  description: 'Vehicles you are tracking',
                  href: '/watchlist',
                },
              ].map((item) => (
                <Link key={item.label} href={item.href}>
                  <Card className="cursor-pointer space-y-1 p-4 transition-colors hover:border-gold/50">
                    <p className="text-sm font-semibold text-textPrimary">{item.label}</p>
                    <p className="text-xs text-textSecondary">{item.description}</p>
                    <ArrowRight size={14} className="mt-2 text-gold" />
                  </Card>
                </Link>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Quick Actions */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Quick Actions</h2>
          <div className="flex flex-wrap gap-2">
            {userRole === 'admin' ? (
              <>
                <Link href="/dealers">
                  <Button variant="outline" size="sm">
                    Add Dealer
                  </Button>
                </Link>
                <Link href="/brokers">
                  <Button variant="outline" size="sm">
                    Add Broker
                  </Button>
                </Link>
                <Link href="/operations">
                  <Button variant="outline" size="sm">
                    Review Verifications
                  </Button>
                </Link>
                <Link href="/invoices">
                  <Button variant="outline" size="sm">
                    Manage Invoices
                  </Button>
                </Link>
              </>
            ) : userRole === 'dealer' ? (
              <>
                <Link href="/brokers">
                  <Button variant="outline" size="sm">
                    Manage Brokers
                  </Button>
                </Link>
                <Link href="/customers">
                  <Button variant="outline" size="sm">
                    Manage Customers
                  </Button>
                </Link>
                <Link href="/auction-accounts/assignments">
                  <Button variant="outline" size="sm">
                    Account Assignments
                  </Button>
                </Link>
                <Link href="/invoices">
                  <Button variant="outline" size="sm">
                    Invoices
                  </Button>
                </Link>
              </>
            ) : userRole === 'broker' ? (
              <>
                <Link href="/auction-accounts/assignments">
                  <Button variant="outline" size="sm">
                    Manage Assignments
                  </Button>
                </Link>
                <Link href="/customers">
                  <Button variant="outline" size="sm">
                    View Customers
                  </Button>
                </Link>
                <Link href="/bids">
                  <Button variant="outline" size="sm">
                    Place a Bid
                  </Button>
                </Link>
                <Link href="/vehicle-search">
                  <Button variant="outline" size="sm">
                    Search Vehicles
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <Link href="/vehicle-search">
                  <Button variant="outline" size="sm">
                    Browse Vehicles
                  </Button>
                </Link>
                <Link href="/watchlist">
                  <Button variant="outline" size="sm">
                    My Watchlist
                  </Button>
                </Link>
                <Link href="/my-bids">
                  <Button variant="outline" size="sm">
                    My Bids
                  </Button>
                </Link>
                <Link href="/my-purchases">
                  <Button variant="outline" size="sm">
                    My Purchases
                  </Button>
                </Link>
              </>
            )}
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
