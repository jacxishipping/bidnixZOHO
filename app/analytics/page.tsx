'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CarFront,
  CreditCard,
  DollarSign,
  Gavel,
  Trophy,
  TrendingUp,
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
  PieChart,
  Pie,
  Cell,
  Legend,
  AreaChart,
  Area,
} from 'recharts';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import type {
  DashboardAnalytics as AnalyticsResponse,
  BrokerListItem,
  PaginatedResponse,
  Bid,
  Purchase,
  PurchaseListResponse,
  Vehicle,
} from '@/shared/types';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const PIE_COLORS = ['hsl(var(--gold))', '#10b981', '#ef4444', '#f59e0b', '#6366f1', '#8b5cf6'];
type OverviewStatKey = keyof AnalyticsResponse['overview'];
type ExtendedStatKey = 'totalRevenue' | 'totalPurchases' | 'totalVehicles' | 'winRate';
type AnalyticsTab = 'overview' | 'value' | 'inventory' | 'performance';

const statIcons = {
  totalDealers: Building2,
  totalBrokers: Activity,
  bidsToday: Gavel,
  winsToday: Trophy,
  totalRevenue: DollarSign,
  totalPurchases: CreditCard,
  totalVehicles: CarFront,
  winRate: TrendingUp,
} as const;

type AnalyticsCopy = {
  title: string;
  description: string;
  overviewStats: Array<{ key: OverviewStatKey; label: string }>;
  extendedStats: Array<{ key: ExtendedStatKey; label: string }>;
  bidTrendTitle: string;
  outcomeNote: string;
  leaderboardTitle: string;
  leaderboardDealerColumn: string;
  revenueBadge: string;
};

function getAnalyticsCopy(role: string | undefined): AnalyticsCopy {
  if (role === 'dealer') {
    return {
      title: 'Dealer Analytics',
      description:
        'Performance insights for your owned dealerships, broker network, purchased inventory, and bidding outcomes.',
      overviewStats: [
        { key: 'totalDealers', label: 'My Dealerships' },
        { key: 'totalBrokers', label: 'Network Brokers' },
        { key: 'bidsToday', label: 'Bids Today' },
        { key: 'winsToday', label: 'Wins Today' },
      ],
      extendedStats: [
        { key: 'totalRevenue', label: 'Scoped Revenue' },
        { key: 'totalPurchases', label: 'Scoped Purchases' },
        { key: 'totalVehicles', label: 'Purchased Inventory' },
        { key: 'winRate', label: 'Network Win Rate' },
      ],
      bidTrendTitle: 'Dealer Bid Volume Trend',
      outcomeNote: 'Current won versus lost totals inside your dealer scope',
      leaderboardTitle: 'Broker Network Leaderboard',
      leaderboardDealerColumn: 'Dealership',
      revenueBadge: 'Scoped',
    };
  }

  if (role === 'broker') {
    return {
      title: 'Broker Analytics',
      description: 'Analytics for your assigned dealer scope and granted auction-account activity.',
      overviewStats: [
        { key: 'totalDealers', label: 'Assigned Dealers' },
        { key: 'totalBrokers', label: 'Dealer Brokers' },
        { key: 'bidsToday', label: 'Bids Today' },
        { key: 'winsToday', label: 'Wins Today' },
      ],
      extendedStats: [
        { key: 'totalRevenue', label: 'Scoped Revenue' },
        { key: 'totalPurchases', label: 'Accessible Purchases' },
        { key: 'totalVehicles', label: 'Accessible Inventory' },
        { key: 'winRate', label: 'Broker-Scope Win Rate' },
      ],
      bidTrendTitle: 'Broker Bid Volume Trend',
      outcomeNote: 'Current won versus lost totals inside your accessible account scope',
      leaderboardTitle: 'Dealer Broker Leaderboard',
      leaderboardDealerColumn: 'Dealership',
      revenueBadge: 'Scoped',
    };
  }

  if (role === 'customer') {
    return {
      title: 'Customer Analytics',
      description:
        'Analytics for the dealer scope and auction-account activity visible to your customer account.',
      overviewStats: [
        { key: 'totalDealers', label: 'Assigned Dealers' },
        { key: 'totalBrokers', label: 'Dealer Brokers' },
        { key: 'bidsToday', label: 'Bids Today' },
        { key: 'winsToday', label: 'Wins Today' },
      ],
      extendedStats: [
        { key: 'totalRevenue', label: 'Scoped Revenue' },
        { key: 'totalPurchases', label: 'Accessible Purchases' },
        { key: 'totalVehicles', label: 'Accessible Inventory' },
        { key: 'winRate', label: 'Customer-Scope Win Rate' },
      ],
      bidTrendTitle: 'Customer Bid Volume Trend',
      outcomeNote: 'Current won versus lost totals inside your accessible account scope',
      leaderboardTitle: 'Dealer Broker Leaderboard',
      leaderboardDealerColumn: 'Dealership',
      revenueBadge: 'Scoped',
    };
  }

  return {
    title: 'Advanced Analytics',
    description: 'Comprehensive performance insights across all operations.',
    overviewStats: [
      { key: 'totalDealers', label: 'Dealers' },
      { key: 'totalBrokers', label: 'Brokers' },
      { key: 'bidsToday', label: 'Bids Today' },
      { key: 'winsToday', label: 'Wins Today' },
    ],
    extendedStats: [
      { key: 'totalRevenue', label: 'Total Revenue' },
      { key: 'totalPurchases', label: 'Total Purchases' },
      { key: 'totalVehicles', label: 'Total Vehicles' },
      { key: 'winRate', label: 'Win Rate' },
    ],
    bidTrendTitle: 'Bid Volume Trend',
    outcomeNote: 'Current won versus lost totals',
    leaderboardTitle: 'Broker Leaderboard',
    leaderboardDealerColumn: 'Dealer',
    revenueBadge: 'Global',
  };
}

export default function AnalyticsPage() {
  const userRole = useAuthStore((state) => state.user?.role);
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');
  const { data, loading, error } = useGet<AnalyticsResponse>('/analytics/dashboard');
  const { data: brokersData } = useGet<PaginatedResponse<BrokerListItem>>(
    '/brokers?limit=100&offset=0',
  );
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>('/bids?limit=200&offset=0');
  const { data: purchasesData } = useGet<PurchaseListResponse>(
    '/purchases?includeSummary=true&limit=200&offset=0',
  );
  const { data: vehiclesData } = useGet<PaginatedResponse<Vehicle>>('/vehicles?limit=200&offset=0');

  // Derived analytics
  const brokerLeaderboard = useMemo(() => {
    if (!brokersData?.data) return [];
    return [...brokersData.data]
      .sort((a, b) => b.performance.winRate - a.performance.winRate)
      .slice(0, 10);
  }, [brokersData]);

  const bidStatusDistribution = useMemo(() => {
    if (!bidsData?.data) return [];
    const counts: Record<string, number> = {};
    for (const bid of bidsData.data) {
      counts[bid.status] = (counts[bid.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [bidsData]);

  const vehicleStatusDistribution = useMemo(() => {
    if (!vehiclesData?.data) return [];
    const counts: Record<string, number> = {};
    for (const v of vehiclesData.data) {
      counts[v.status] = (counts[v.status] ?? 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [vehiclesData]);

  const platformDistribution = useMemo(() => {
    if (!vehiclesData?.data) return [];
    const counts: Record<string, number> = {};
    for (const v of vehiclesData.data) {
      const key = v.platform.toUpperCase();
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [vehiclesData]);

  const bidAmountTrend = useMemo(() => {
    if (!bidsData?.data) return [];
    const byDate: Record<string, { total: number; count: number }> = {};
    for (const bid of bidsData.data) {
      const date = new Date(bid.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      if (!byDate[date]) byDate[date] = { total: 0, count: 0 };
      byDate[date].total += Number(bid.amount);
      byDate[date].count += 1;
    }
    return Object.entries(byDate)
      .map(([date, { total, count }]) => ({
        date,
        total: Math.round(total),
        avg: Math.round(total / count),
      }))
      .slice(-14);
  }, [bidsData]);

  const purchases = purchasesData?.data ?? [];
  const totalPurchases = purchasesData?.summary?.totalPurchases ?? purchases.length;
  const purchaseRevenue =
    purchasesData?.summary?.totalRevenue ??
    purchases.reduce((sum, purchase) => sum + Number(purchase.totalCost), 0);
  const purchasedVehicleIds = new Set(purchases.map((purchase) => purchase.vehicleId));
  const unreconciledWonBidRevenue = useMemo(() => {
    const wonBidTotalsByVehicle = new Map<string, number>();

    for (const bid of bidsData?.data ?? []) {
      if (bid.status !== 'won' || purchasedVehicleIds.has(bid.vehicleId)) {
        continue;
      }

      const currentAmount = wonBidTotalsByVehicle.get(bid.vehicleId) ?? 0;
      wonBidTotalsByVehicle.set(bid.vehicleId, Math.max(currentAmount, Number(bid.amount)));
    }

    return Array.from(wonBidTotalsByVehicle.values()).reduce((sum, amount) => sum + amount, 0);
  }, [bidsData, purchasedVehicleIds]);
  const totalRevenue = purchaseRevenue + unreconciledWonBidRevenue;
  const totalVehicles = vehiclesData?.total ?? 0;
  const totalBids = bidsData?.total ?? 0;
  const avgBidAmount =
    totalBids > 0
      ? (bidsData?.data ?? []).reduce((s, b) => s + Number(b.amount), 0) / totalBids
      : 0;
  const winRate = data
    ? data.charts.winsVsLosses.wins /
      Math.max(data.charts.winsVsLosses.wins + data.charts.winsVsLosses.losses, 1)
    : 0;
  const analyticsCopy = getAnalyticsCopy(userRole);

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={8} rows={10} />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load analytics" message={error} />
      </AppShell>
    );
  }

  if (!data) return null;

  const outcomeChart = [
    { label: 'Won', total: data.charts.winsVsLosses.wins },
    { label: 'Lost', total: data.charts.winsVsLosses.losses },
  ];
  const tabs = [
    { id: 'overview', label: 'Overview', icon: <Activity size={16} /> },
    { id: 'value', label: 'Value', icon: <DollarSign size={16} /> },
    { id: 'inventory', label: 'Inventory', icon: <CarFront size={16} /> },
    { id: 'performance', label: 'Performance', icon: <Trophy size={16} /> },
  ] as const;

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={analyticsCopy.title} description={analyticsCopy.description} />

        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={(tab) => setActiveTab(tab as AnalyticsTab)}
          ariaLabel="Analytics views"
        />

        {activeTab === 'overview' ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {analyticsCopy.overviewStats.map((card) => {
                const Icon = statIcons[card.key];
                return (
                  <Card key={card.key} className="flex items-center justify-between p-5">
                    <div>
                      <p className="text-sm text-textSecondary">{card.label}</p>
                      <p className="text-2xl font-semibold">{data.overview[card.key]}</p>
                    </div>
                    <Icon size={18} className="text-gold" />
                  </Card>
                );
              })}
            </div>

            <div className="grid gap-6 xl:grid-cols-3">
              <Card className="p-4 sm:p-6 xl:col-span-2">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold">{analyticsCopy.bidTrendTitle}</h2>
                  <Badge className="border-gold/30 bg-gold/10 text-gold">Last 14 days</Badge>
                </div>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.charts.bidsOverTime}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="date"
                        stroke="hsl(var(--text-secondary))"
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis stroke="hsl(var(--text-secondary))" allowDecimals={false} />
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

              <Card className="p-4 sm:p-6">
                <h2 className="mb-4 text-base font-semibold">Win Ratio</h2>
                <div className="space-y-4">
                  <div className="rounded-lg border border-border bg-background p-4">
                    <p className="text-sm text-textSecondary">Won bids</p>
                    <p className="mt-1 text-2xl font-semibold text-emerald-600">
                      {data.charts.winsVsLosses.wins}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background p-4">
                    <p className="text-sm text-textSecondary">Lost bids</p>
                    <p className="mt-1 text-2xl font-semibold text-red-600">
                      {data.charts.winsVsLosses.losses}
                    </p>
                  </div>
                  <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
                    <p className="text-sm text-textSecondary">Overall Win Rate</p>
                    <p className="mt-1 text-2xl font-semibold text-gold">
                      {(winRate * 100).toFixed(1)}%
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          </>
        ) : null}

        {activeTab === 'value' ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <Card className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-textSecondary">
                    {analyticsCopy.extendedStats[0].label}
                  </p>
                  <p className="text-2xl font-semibold">{usd.format(totalRevenue)}</p>
                </div>
                <DollarSign size={18} className="text-gold" />
              </Card>
              <Card className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-textSecondary">
                    {analyticsCopy.extendedStats[1].label}
                  </p>
                  <p className="text-2xl font-semibold">{totalPurchases}</p>
                </div>
                <CreditCard size={18} className="text-gold" />
              </Card>
              <Card className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-textSecondary">
                    {analyticsCopy.extendedStats[2].label}
                  </p>
                  <p className="text-2xl font-semibold">{totalVehicles}</p>
                </div>
                <CarFront size={18} className="text-gold" />
              </Card>
              <Card className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-textSecondary">
                    {analyticsCopy.extendedStats[3].label}
                  </p>
                  <p className="text-2xl font-semibold">{(winRate * 100).toFixed(1)}%</p>
                </div>
                <TrendingUp size={18} className="text-gold" />
              </Card>
            </div>

            {bidAmountTrend.length > 0 ? (
              <Card className="p-4 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold">Bid Amount Trend</h2>
                  <div className="flex items-center gap-2 text-xs text-textSecondary">
                    <span>Avg Bid: {usd.format(avgBidAmount)}</span>
                  </div>
                </div>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={bidAmountTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="date"
                        stroke="hsl(var(--text-secondary))"
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis stroke="hsl(var(--text-secondary))" />
                      <Tooltip formatter={(value: number) => usd.format(value)} />
                      <Area
                        type="monotone"
                        dataKey="total"
                        stroke="hsl(var(--gold))"
                        fill="hsl(var(--gold))"
                        fillOpacity={0.1}
                        strokeWidth={2}
                        name="Total"
                      />
                      <Area
                        type="monotone"
                        dataKey="avg"
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.1}
                        strokeWidth={2}
                        name="Average"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            ) : null}
          </>
        ) : null}

        {activeTab === 'inventory' ? (
          <>
            <div className="grid gap-6 md:grid-cols-3">
              {bidStatusDistribution.length > 0 ? (
                <Card className="p-4 sm:p-6">
                  <h2 className="mb-4 text-base font-semibold">Bid Status Distribution</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={bidStatusDistribution}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label={(entry) => `${entry.name}: ${entry.value}`}
                        >
                          {bidStatusDistribution.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              ) : null}

              {vehicleStatusDistribution.length > 0 ? (
                <Card className="p-4 sm:p-6">
                  <h2 className="mb-4 text-base font-semibold">Vehicle Status Distribution</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={vehicleStatusDistribution}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label={(entry) => `${entry.name}: ${entry.value}`}
                        >
                          {vehicleStatusDistribution.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              ) : null}

              {platformDistribution.length > 0 ? (
                <Card className="p-4 sm:p-6">
                  <h2 className="mb-4 text-base font-semibold">Platform Distribution</h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={platformDistribution}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label={(entry) => `${entry.name}: ${entry.value}`}
                        >
                          {platformDistribution.map((_, i) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
              ) : null}
            </div>
          </>
        ) : null}

        {activeTab === 'performance' ? (
          <>
            <Card className="p-4 sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold">Bid Outcomes</h2>
                <p className="text-sm text-textSecondary">{analyticsCopy.outcomeNote}</p>
              </div>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={outcomeChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="label" stroke="hsl(var(--text-secondary))" />
                    <YAxis stroke="hsl(var(--text-secondary))" allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="total" radius={[6, 6, 0, 0]}>
                      <Cell fill="#10b981" />
                      <Cell fill="#ef4444" />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Row 7: Broker Leaderboard */}
            {brokerLeaderboard.length > 0 ? (
              <Card className="p-4 sm:p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold">{analyticsCopy.leaderboardTitle}</h2>
                  <Badge className="border-gold/30 bg-gold/10 text-gold">
                    Top {brokerLeaderboard.length}
                  </Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                    <thead>
                      <tr>
                        {[
                          'Rank',
                          'Broker',
                          'Email',
                          analyticsCopy.leaderboardDealerColumn,
                          'Total Bids',
                          'Win Rate',
                        ].map((h) => (
                          <th
                            key={h}
                            className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {brokerLeaderboard.map((broker, index) => (
                        <tr key={broker.id} className="transition-colors hover:bg-background/70">
                          <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                            {index === 0
                              ? '🥇'
                              : index === 1
                                ? '🥈'
                                : index === 2
                                  ? '🥉'
                                  : `#${index + 1}`}
                          </td>
                          <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                            {broker.user.name}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textSecondary">
                            {broker.user.email}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textSecondary">
                            {broker.dealer.name}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textSecondary">
                            {broker.performance.totalBids}
                          </td>
                          <td className="border-b border-border px-3 py-3">
                            <span
                              className={`font-semibold ${broker.performance.winRate >= 0.5 ? 'text-emerald-600' : 'text-red-600'}`}
                            >
                              {(broker.performance.winRate * 100).toFixed(1)}%
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ) : null}
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
