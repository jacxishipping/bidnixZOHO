'use client';

import Link from 'next/link';
import { use, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { Check, Copy, Award, Gavel, TrendingUp, BarChart3 } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import type { BrokerListItem, Bid, PaginatedResponse, BidStatus } from '@/shared/types';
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

export default function BrokerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [copiedCode, setCopiedCode] = useState(false);
  const { data: broker, loading, error, errorInfo } = useGet<BrokerListItem>(`/brokers/${id}`);
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>(
    `/bids?brokerId=${id}&limit=50&offset=0`,
  );

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  const onCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
      showToast({
        title: 'Code copied',
        description: `Broker code ${code} copied.`,
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Copy failed',
        description: 'Unable to copy broker code.',
        variant: 'error',
      });
    }
  };

  if (!loading && errorInfo?.status === 404) notFound();
  if (loading && !broker)
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  if (error)
    return (
      <AppShell>
        <ApiFallback title="Unable to load broker" message={error} />
      </AppShell>
    );
  if (!broker) return null;

  const bids = bidsData?.data ?? [];
  const wonBids = bids.filter((b) => b.status === 'won');
  const totalBidAmount = bids.reduce((sum, b) => sum + Number(b.amount), 0);
  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Brokers', href: '/brokers' },
    { label: broker.user.name },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={broker.user.name}
          description={broker.user.email}
          breadcrumbs={breadcrumbs}
          badge={{ label: 'Broker', tone: 'info' }}
        />

        {/* Performance Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Gavel size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Total Bids</p>
                <p className="text-2xl font-semibold">{broker.performance.totalBids}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <TrendingUp size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Win Rate</p>
                <p className="text-2xl font-semibold">
                  {(broker.performance.winRate * 100).toFixed(1)}%
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Award size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Won Bids</p>
                <p className="text-2xl font-semibold">{wonBids.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <BarChart3 size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Total Bid Value</p>
                <p className="text-2xl font-semibold">{usd.format(totalBidAmount)}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Broker Profile */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Broker Profile</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-textSecondary">Broker ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{broker.id}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Broker Code</p>
              <div className="mt-1 flex items-center gap-2">
                <p className="text-sm font-medium text-textPrimary">{broker.brokerCode}</p>
                <Button
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  onClick={() => void onCopyCode(broker.brokerCode)}
                  title={copiedCode ? 'Copied' : 'Copy code'}
                >
                  {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                </Button>
              </div>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Dealer</p>
              <Link
                href={`/dealers/${broker.dealerId}`}
                className="mt-1 block text-sm font-medium text-gold hover:underline"
              >
                {broker.dealer.name}
              </Link>
            </div>
            <div>
              <p className="text-sm text-textSecondary">User ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{broker.userId}</p>
            </div>
          </div>
        </Card>

        {/* Bid History */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Recent Bids</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">No bids have been placed by this broker.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Amount', 'Status', 'Vehicle ID', 'Customer ID', 'Date'].map((h) => (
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
                        <Link
                          href={`/customers/${bid.customerId}`}
                          className="text-gold hover:underline"
                        >
                          {bid.customerId.slice(0, 8)}...
                        </Link>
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
