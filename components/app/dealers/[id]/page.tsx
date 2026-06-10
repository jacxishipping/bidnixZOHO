'use client';

import Link from 'next/link';
import { use, useMemo } from 'react';
import { notFound } from 'next/navigation';
import { Building2, Users, Gavel, CreditCard, TrendingUp } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import type { Dealer, BrokerListItem, Bid, PaginatedResponse, BidStatus } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const statusToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

export default function DealerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: dealer, loading, error } = useGet<Dealer>(`/dealers/${id}`);
  const { data: brokersData } = useGet<PaginatedResponse<BrokerListItem>>(
    `/brokers?dealerId=${id}&limit=50&offset=0`,
  );
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>(
    `/bids?dealerId=${id}&limit=20&offset=0`,
  );

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  if (!loading && !dealer && !error) notFound();
  if (loading && !dealer)
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  if (error)
    return (
      <AppShell>
        <ApiFallback title="Unable to load dealer" message={error} />
      </AppShell>
    );
  if (!dealer) return null;

  const brokers = brokersData?.data ?? [];
  const bids = bidsData?.data ?? [];
  const wonBids = bids.filter((b) => b.status === 'won');
  const totalBidAmount = bids.reduce((sum, b) => sum + Number(b.amount), 0);

  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Dealers', href: '/dealers' },
    { label: dealer.name },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={dealer.name}
          description={`Owner: ${dealer.owner.name} (${dealer.owner.email})`}
          breadcrumbs={breadcrumbs}
          badge={{ label: 'Dealer', tone: 'info' }}
          actions={<Building2 size={24} className="text-gold" />}
        />

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Users size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Brokers</p>
                <p className="text-2xl font-semibold">{brokers.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Gavel size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Recent Bids</p>
                <p className="text-2xl font-semibold">{bids.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <TrendingUp size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Won Bids</p>
                <p className="text-2xl font-semibold">{wonBids.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <CreditCard size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Total Bid Value</p>
                <p className="text-2xl font-semibold">{usd.format(totalBidAmount)}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Dealer Info */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Dealer Information</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-textSecondary">Dealer ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{dealer.id}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Owner</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">{dealer.owner.name}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Owner Email</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">{dealer.owner.email}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Created</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">
                {formatDate.format(new Date(dealer.createdAt))}
              </p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Updated</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">
                {formatDate.format(new Date(dealer.updatedAt))}
              </p>
            </div>
          </div>
        </Card>

        {/* Brokers List */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Brokers ({brokers.length})</h2>
          {brokers.length === 0 ? (
            <p className="text-sm text-textSecondary">No brokers are assigned to this dealer.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Name', 'Email', 'Code', 'Total Bids', 'Win Rate'].map((h) => (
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
                  {brokers.map((broker) => (
                    <tr key={broker.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link href={`/brokers/${broker.id}`} className="text-gold hover:underline">
                          {broker.user.name}
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {broker.user.email}
                      </td>
                      <td className="border-b border-border px-3 py-3 font-mono text-textSecondary">
                        {broker.brokerCode}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {broker.performance.totalBids}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {(broker.performance.winRate * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Recent Bids */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Recent Bids</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">No bids found for this dealer.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Amount', 'Status', 'Vehicle ID', 'Broker ID', 'Date'].map((h) => (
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
                  {bids.map((bid) => (
                    <tr key={bid.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link href={`/bids/${bid.id}`} className="text-gold hover:underline">
                          {usd.format(Number(bid.amount))}
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        <Link
                          href={`/vehicles/${bid.vehicleId}`}
                          className="text-gold hover:underline"
                        >
                          {bid.vehicleId.slice(0, 8)}...
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.brokerId.slice(0, 8)}...
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {formatDate.format(new Date(bid.createdAt))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </AppShell>
  );
}
