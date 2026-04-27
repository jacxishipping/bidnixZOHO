'use client';

import Link from 'next/link';
import { Activity, ArrowRight, CircleAlert, ShieldCheck } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import type { PaginatedResponse, SystemHealthResponse } from '@/shared/types';

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

const dependencyTone = (status: string) => {
  if (status === 'ok') return 'success';
  if (status === 'not_configured') return 'muted';
  return 'warning';
};

const quickLinks = [
  { href: '/analytics', label: 'Open analytics' },
  { href: '/activity', label: 'Review activity timeline' },
  { href: '/settings', label: 'Manage users and auction accounts' },
  { href: '/notifications', label: 'Review system alerts' },
];

export default function OperationsPage() {
  const { data: health, loading: healthLoading, error: healthError } = useGet<SystemHealthResponse>('/health');
  const { data: activity, loading: activityLoading, error: activityError } = useGet<PaginatedResponse<ActivityEvent>>('/activity?limit=6&offset=0');

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Operations"
          description="A quick operating view over service health, recent platform activity, and admin shortcuts."
        />

        {(healthLoading || activityLoading) ? <PageSkeleton cards={3} rows={6} /> : null}
        {healthError ? <ApiFallback title="Unable to load service health" message={healthError} /> : null}
        {activityError ? <ApiFallback title="Unable to load recent activity" message={activityError} /> : null}

        {!healthLoading && !healthError && health ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
            <div className="space-y-4">
              <Card className="space-y-4 p-4 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Platform Health</h2>
                    <p className="text-sm text-textSecondary">Current backend dependency status and latency snapshot.</p>
                  </div>
                  <Badge tone={health.status === 'ok' ? 'success' : 'warning'}>
                    {health.status === 'ok' ? 'Healthy' : 'Degraded'}
                  </Badge>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {Object.entries(health.dependencies).map(([key, dependency]) => (
                    <div key={key} className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium capitalize text-textPrimary">{key}</p>
                        <Badge tone={dependencyTone(dependency.status)}>{dependency.status.replace(/_/g, ' ')}</Badge>
                      </div>
                      <p className="text-sm text-textSecondary">
                        {dependency.latencyMs !== undefined ? `${dependency.latencyMs} ms latency` : 'Latency unavailable'}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-border bg-background/60 p-4 text-sm text-textSecondary">
                  Last health sample: {new Date(health.timestamp).toLocaleString('en-US')}
                </div>
              </Card>

              <Card className="space-y-4 p-4 sm:p-6">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Recent Activity</h2>
                    <p className="text-sm text-textSecondary">Most recent auditable events flowing through the platform.</p>
                  </div>
                  <Link href="/activity" className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-textPrimary transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                    Open timeline
                  </Link>
                </div>

                <div className="space-y-3">
                  {(activity?.data ?? []).length === 0 ? (
                    <p className="text-sm text-textSecondary">No activity captured yet.</p>
                  ) : (
                    activity?.data.map((event) => (
                      <div key={event.id} className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
                        <div className="mt-0.5 rounded-full bg-gold/10 p-2 text-gold">
                          <Activity size={16} />
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-textPrimary">{event.title}</p>
                          {event.body ? <p className="text-sm text-textSecondary">{event.body}</p> : null}
                          <p className="text-xs text-textSecondary">
                            {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            <div className="space-y-4">
              <Card className="space-y-4 p-4 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Quick Actions</h2>
                  <p className="text-sm text-textSecondary">Jump into the admin surfaces used most often during incidents and reviews.</p>
                </div>

                <div className="space-y-3">
                  {quickLinks.map((link) => (
                    <Link key={link.href} href={link.href} className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm font-medium text-textPrimary transition-colors hover:bg-background">
                      <span>{link.label}</span>
                      <ArrowRight size={16} className="text-textSecondary" />
                    </Link>
                  ))}
                </div>
              </Card>

              <Card className="space-y-4 p-4 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Operator Notes</h2>
                  <p className="text-sm text-textSecondary">Fast checks to use when rollout or live bidding behavior looks suspicious.</p>
                </div>

                <div className="space-y-3 text-sm text-textSecondary">
                  <div className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
                    <ShieldCheck size={18} className="mt-0.5 text-emerald-600" />
                    <p>Use the deploy workflow health gates plus this page to confirm Redis and Browserless recovered after each rollout.</p>
                  </div>
                  <div className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
                    <CircleAlert size={18} className="mt-0.5 text-amber-600" />
                    <p>If notifications spike or auth failures appear in the timeline, check the recent activity feed before touching dealer or broker data.</p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}