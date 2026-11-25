'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Eye, FileText, Gavel, Search, ShieldAlert, BadgeDollarSign, CarFront } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiFallback } from '@/components/shared/api-fallback';
import { useGet } from '@/hooks/useApi';
import { getTotalPages } from '@/lib/pagination';
import type { PaginatedResponse } from '@/shared/types';

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
  metadata: Record<string, unknown> | null;
  actor: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  references: Array<{
    id: string;
    kind: string;
    label: string;
  }>;
};

const DEFAULT_PAGE_SIZE = 15;

const getActivityIcon = (type: string) => {
  if (type.includes('login') || type.includes('session'))
    return <ShieldAlert size={18} className="text-rose-500" />;
  if (type.includes('bid')) return <Gavel size={18} className="text-blue-500" />;
  if (type.includes('purchase')) return <CarFront size={18} className="text-emerald-500" />;
  if (type.includes('invoice')) return <FileText size={18} className="text-indigo-500" />;
  if (type.includes('payment')) return <BadgeDollarSign size={18} className="text-emerald-500" />;
  if (type.includes('watchlist')) return <Eye size={18} className="text-amber-500" />;
  if (type.includes('policy') || type.includes('access'))
    return <ShieldAlert size={18} className="text-rose-500" />;
  return <Search size={18} className="text-slate-400" />;
};

const formatActivityType = (type: string) => type.replace(/_/g, ' ');

const formatMetadataValue = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.join(', ');
  }

  if (value && typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
};

const getVisibleMetadataEntries = (event: ActivityEvent) => {
  if (!event.metadata || typeof event.metadata !== 'object') {
    return [];
  }

  const hiddenKeys = event.type.startsWith('watchlist_')
    ? new Set(['lotNumber', 'platform', 'saleTitle'])
    : new Set<string>();

  return Object.entries(event.metadata).filter(([key]) => !hiddenKeys.has(key));
};

const ActivitySkeleton = () => (
  <div className="animate-pulse space-y-4">
    {Array.from({ length: 8 }).map((_, i) => (
      <Card key={i} className="flex gap-4 p-4">
        <div className="h-10 w-10 shrink-0 rounded-full bg-border" />
        <div className="flex-1 space-y-2">
          <div className="h-5 w-48 rounded bg-border" />
          <div className="h-4 w-96 max-w-full rounded bg-border" />
        </div>
      </Card>
    ))}
  </div>
);

export default function ActivityPage() {
  const [currentPage, setCurrentPage] = useState(1);
  const searchParams = useSearchParams();
  const offset = (currentPage - 1) * DEFAULT_PAGE_SIZE;
  const auctionAccountId = searchParams.get('auctionAccountId')?.trim() || '';

  const queryParams = new URLSearchParams({
    limit: String(DEFAULT_PAGE_SIZE),
    offset: String(offset),
  });

  if (auctionAccountId) {
    queryParams.set('auctionAccountId', auctionAccountId);
  }

  const {
    data: response,
    loading,
    error,
  } = useGet<PaginatedResponse<ActivityEvent>>(`/activity?${queryParams.toString()}`);

  const activities = response?.data ?? [];
  const totalPages = response ? getTotalPages(response.total, DEFAULT_PAGE_SIZE) : 0;

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Activity Timeline"
          description={
            auctionAccountId
              ? 'A filtered ledger of actions tied to this shared auction account, including who submitted bids and changed access.'
              : 'A real-time ledger of actions taken by users across accounts, bids, and invoices.'
          }
        />

        {auctionAccountId ? (
          <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-textPrimary">
                Shared account audit filter active
              </p>
              <p className="text-xs text-textSecondary">Auction account ID: {auctionAccountId}</p>
            </div>
            <Link href="/activity" className="text-sm font-medium text-gold hover:underline">
              Clear filter
            </Link>
          </Card>
        ) : null}

        {error && <ApiFallback title="Unable to load activity" message={error} />}

        {loading && !activities.length ? (
          <ActivitySkeleton />
        ) : (
          <div className="space-y-3">
            {activities.length === 0 && !loading && (
              <Card className="p-8 text-center text-textSecondary">No activity events found.</Card>
            )}

            {activities.map((event, index) => (
              <div key={event.id} className="group relative flex gap-5">
                <div className="flex shrink-0 flex-col items-center">
                  <div className="z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card shadow-sm transition-colors group-hover:border-gold/50">
                    {getActivityIcon(event.type)}
                  </div>
                  {index !== activities.length - 1 && (
                    <div className="mt-2 h-full w-px bg-border transition-colors group-hover:bg-gold/30" />
                  )}
                </div>
                <div className="flex-1 pb-6 pt-1">
                  <Card className="space-y-2 p-4 transition-all hover:border-gold/30 hover:shadow-md">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="font-medium leading-tight text-textPrimary">{event.title}</h3>
                      <span
                        className="rounded border border-border bg-background px-2 py-0.5 text-xs font-medium text-textSecondary"
                        title={new Date(event.createdAt).toLocaleString()}
                      >
                        {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-textSecondary">
                      <Badge tone="muted">{formatActivityType(event.type)}</Badge>
                      <Badge tone="muted">
                        {event.actor ? `${event.actor.name} (${event.actor.role})` : 'System'}
                      </Badge>
                      {event.actor?.email ? <span>{event.actor.email}</span> : null}
                    </div>
                    {event.body && <p className="text-sm text-textSecondary">{event.body}</p>}
                    {event.references.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {event.references.slice(0, 4).map((reference) => (
                          <span
                            key={`${event.id}-${reference.kind}-${reference.id}`}
                            className="rounded border border-border/50 bg-background px-1.5 py-0.5 font-mono text-[10px] text-textSecondary"
                          >
                            <span className="mr-1 opacity-60">{reference.kind}:</span>
                            {reference.label}
                          </span>
                        ))}
                      </div>
                    )}
                    {getVisibleMetadataEntries(event).length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-1">
                        {getVisibleMetadataEntries(event)
                          .slice(0, 4)
                          .map(([key, val]) => (
                            <span
                              key={key}
                              className="rounded border border-border/50 bg-background px-1.5 py-0.5 font-mono text-[10px] text-textSecondary"
                            >
                              <span className="mr-1 opacity-60">{key}:</span>
                              {formatMetadataValue(val)}
                            </span>
                          ))}
                      </div>
                    )}
                  </Card>
                </div>
              </div>
            ))}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4">
                <p className="text-sm text-textSecondary">
                  Showing {activities.length} of {response?.total} events
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
