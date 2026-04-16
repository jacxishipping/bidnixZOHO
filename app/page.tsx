'use client';

import { Activity, CarFront, Gavel, Users } from 'lucide-react';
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

const statIcons = [Users, Activity, Gavel, CarFront];

const formatCompact = (value: number) => new Intl.NumberFormat('en-US', { notation: 'compact' }).format(value);

const DashboardSkeleton = () => (
  <section className="space-y-6 animate-pulse">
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

export default function HomePage() {
  const { data, loading, error } = useGet<DashboardResponse>('/analytics/dashboard');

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

  const statItems = [
    { label: 'Total Dealers', value: overview.totalDealers, delta: 'Live' },
    { label: 'Total Brokers', value: overview.totalBrokers, delta: 'Live' },
    { label: 'Bids Today', value: overview.bidsToday, delta: 'Today' },
    { label: 'Wins Today', value: overview.winsToday, delta: 'Today' },
  ];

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
          <h1 className="text-2xl font-semibold">Account Sharing Overview</h1>
          <p className="text-sm text-textSecondary">Monitor customer activity, active auction accounts, and bidding velocity in real time.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statItems.map((stat, index) => {
            const Icon = statIcons[index];
            return (
              <Card key={stat.label} className="space-y-3 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-textSecondary">{stat.label}</span>
                  <div className="rounded-lg bg-background p-2 text-textSecondary">
                    <Icon size={16} />
                  </div>
                </div>
                <div className="flex items-end justify-between gap-3">
                  <p className="text-2xl font-semibold tracking-tight">{formatCompact(stat.value)}</p>
                  <Badge className="border-gold/30 bg-gold/10 text-gold">{stat.delta}</Badge>
                </div>
              </Card>
            );
          })}
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2 p-4 sm:p-5">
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
                  <Line type="monotone" dataKey="bids" stroke="hsl(var(--gold))" strokeWidth={3} dot={{ r: 3 }} />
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
      </section>
    </AppShell>
  );
}
