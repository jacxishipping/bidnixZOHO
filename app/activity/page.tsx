'use client';

import { useState } from 'react';
import { Eye, FileText, Gavel, Search, ShieldAlert, BadgeDollarSign, CarFront } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/shared/page-skeleton';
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
  metadata: any;
};

const DEFAULT_PAGE_SIZE = 15;

const getActivityIcon = (type: string) => {
  if (type.includes('bid')) return <Gavel size={18} className="text-blue-500" />;
  if (type.includes('purchase')) return <CarFront size={18} className="text-emerald-500" />;
  if (type.includes('invoice')) return <FileText size={18} className="text-indigo-500" />;
  if (type.includes('payment')) return <BadgeDollarSign size={18} className="text-emerald-500" />;
  if (type.includes('watchlist')) return <Eye size={18} className="text-amber-500" />;
  if (type.includes('policy') || type.includes('access')) return <ShieldAlert size={18} className="text-rose-500" />;
  return <Search size={18} className="text-slate-400" />;
};

const ActivitySkeleton = () => (
  <div className="space-y-4 animate-pulse">
    {Array.from({ length: 8 }).map((_, i) => (
      <Card key={i} className="flex gap-4 p-4">
        <div className="h-10 w-10 shrink-0 rounded-full bg-border" />
        <div className="space-y-2 flex-1">
          <div className="h-5 w-48 rounded bg-border" />
          <div className="h-4 w-96 max-w-full rounded bg-border" />
        </div>
      </Card>
    ))}
  </div>
);

export default function ActivityPage() {
  const [currentPage, setCurrentPage] = useState(1);
  const offset = (currentPage - 1) * DEFAULT_PAGE_SIZE;

  const { data: response, loading, error } = useGet<PaginatedResponse<ActivityEvent>>(
    `/activity?limit=${DEFAULT_PAGE_SIZE}&offset=${offset}`,
  );

  const activities = response?.data ?? [];
  const totalPages = response ? getTotalPages(response.total, DEFAULT_PAGE_SIZE) : 0;

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Activity Timeline"
          description="A real-time ledger of actions taken by users across accounts, bids, and invoices."
        />

        {error && (
          <ApiFallback title="Unable to load activity" message={error} />
        )}

        {loading && !activities.length ? (
          <ActivitySkeleton />
        ) : (
          <div className="space-y-3">
            {activities.length === 0 && !loading && (
              <Card className="p-8 text-center text-textSecondary">
                No activity events found.
              </Card>
            )}

            {activities.map((event, index) => (
              <div key={event.id} className="relative flex gap-5 group">
                <div className="flex flex-col items-center shrink-0">
                  <div className="flex shrink-0 items-center justify-center h-10 w-10 rounded-full bg-card shadow-sm border border-border group-hover:border-gold/50 transition-colors z-10">
                    {getActivityIcon(event.type)}
                  </div>
                  {index !== activities.length - 1 && (
                    <div className="w-px h-full bg-border mt-2 group-hover:bg-gold/30 transition-colors" />
                  )}
                </div>
                <div className="flex-1 pb-6 pt-1">
                  <Card className="p-4 hover:border-gold/30 hover:shadow-md transition-all space-y-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <h3 className="font-medium text-textPrimary leading-tight">
                        {event.title}
                      </h3>
                      <span className="text-xs text-textSecondary font-medium bg-background px-2 py-0.5 rounded border border-border" title={new Date(event.createdAt).toLocaleString()}>
                        {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                    {event.body && <p className="text-sm text-textSecondary">{event.body}</p>}
                    {event.metadata && typeof event.metadata === 'object' && Object.keys(event.metadata).length > 0 && (
                      <div className="flex gap-2 flex-wrap pt-1 border-t border-border mt-3">
                        {Object.entries(event.metadata).slice(0, 3).map(([key, val]) => (
                          <span key={key} className="text-[10px] font-mono text-textSecondary bg-background border border-border/50 px-1.5 py-0.5 rounded">
                            <span className="opacity-60 mr-1">{key}:</span>{String(val)}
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