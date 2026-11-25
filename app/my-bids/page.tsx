'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { Button } from '@/components/ui/button';
import { useGet } from '@/hooks/useApi';
import { getTotalPages } from '@/lib/pagination';
import type { Bid, BidStatus, PaginatedResponse } from '@/shared/types';

const statusToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

const currencyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const PAGE_SIZE = 10;

export default function MyBidsPage() {
  const [currentPage, setCurrentPage] = useState(1);

  const params = new URLSearchParams();
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String((currentPage - 1) * PAGE_SIZE));

  const { data, loading, error } = useGet<PaginatedResponse<Bid>>(`/bids/my?${params.toString()}`);

  const bids = data?.data ?? [];
  const totalPages = getTotalPages(data?.total ?? 0, PAGE_SIZE);

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="My Bids" description="Track the status of all your bids." />

        {loading ? <PageSkeleton cards={1} rows={5} /> : null}
        {error && !loading ? (
          <ApiFallback title="Unable to load your bids" message={error} />
        ) : null}

        {!loading && !error ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-sm">
                <caption className="sr-only">My bids table</caption>
                <thead>
                  <tr>
                    {['Amount', 'Vehicle', 'Status', 'Date'].map((col) => (
                      <th
                        key={col}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bids.map((bid) => (
                    <tr key={bid.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {currencyFormatter.format(Number(bid.amount))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.vehicleId}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(bid.createdAt).toLocaleDateString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {bids.length === 0 ? (
              <p className="text-sm text-textSecondary">You have no bids yet.</p>
            ) : null}

            <div className="flex items-center justify-between border-t border-border pt-4">
              <p className="text-sm text-textSecondary">
                Page {currentPage} of {totalPages || 1}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => p - 1)}
                >
                  <ChevronLeft size={16} />
                </Button>
                <Button
                  variant="outline"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => p + 1)}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
      </section>
    </AppShell>
  );
}
