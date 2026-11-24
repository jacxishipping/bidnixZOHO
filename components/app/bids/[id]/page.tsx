'use client';

import Link from 'next/link';
import { use, useMemo } from 'react';
import { notFound } from 'next/navigation';
import { DollarSign, Clock, User, Car, KeyRound } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import type { Bid, BidStatus, Vehicle } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const statusToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default function BidDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: bid, loading, error, errorInfo } = useGet<Bid>(`/bids/${id}`);
  const { data: vehicle } = useGet<Vehicle>(bid?.vehicleId ? `/vehicles/${bid.vehicleId}` : null);

  const formatDate = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [],
  );

  if (!loading && errorInfo?.status === 404) notFound();
  if (loading && !bid)
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={4} />
      </AppShell>
    );
  if (error)
    return (
      <AppShell>
        <ApiFallback title="Unable to load bid" message={error} />
      </AppShell>
    );
  if (!bid) return null;

  const vehicleName = vehicle
    ? [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
      `Lot ${vehicle.lotNumber}`
    : bid.vehicleId;
  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Bids', href: '/bids' },
    { label: `Bid ${bid.id.slice(0, 8)}` },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={`Bid #${bid.id.slice(0, 8)}`}
          description={`Placed for ${vehicleName}. Review linked vehicle, broker, customer, and submitting user details without leaving the bid context.`}
          breadcrumbs={breadcrumbs}
          actions={<StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />}
        />

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <DollarSign size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Bid Amount</p>
                <p className="text-2xl font-semibold">{usd.format(Number(bid.amount))}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Clock size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Created</p>
                <p className="text-2xl font-semibold">
                  {formatDate.format(new Date(bid.createdAt))}
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Car size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Vehicle</p>
                <p className="truncate text-lg font-semibold">{vehicleName}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <User size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Submitted By</p>
                <p className="text-lg font-semibold">
                  {bid.submittedBy?.name ?? 'System / Unknown'}
                </p>
                <p className="text-sm text-textSecondary">
                  {bid.submittedBy?.email ?? 'No user attached'}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Bid Information */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Bid Information</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-textSecondary">Bid ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{bid.id}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Amount</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">
                {usd.format(Number(bid.amount))}
              </p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Status</p>
              <div className="mt-1">
                <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
              </div>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Vehicle ID</p>
              <Link
                href={`/vehicles/${bid.vehicleId}`}
                className="mt-1 block break-all text-sm font-medium text-gold hover:underline"
              >
                {bid.vehicleId}
              </Link>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Broker ID</p>
              <Link
                href={`/brokers/${bid.brokerId}`}
                className="mt-1 block break-all text-sm font-medium text-gold hover:underline"
              >
                {bid.brokerId}
              </Link>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Customer ID</p>
              <Link
                href={`/customers/${bid.customerId}`}
                className="mt-1 block break-all text-sm font-medium text-gold hover:underline"
              >
                {bid.customerId}
              </Link>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Auction Account ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                {bid.auctionAccountId ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Access Grant ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                {bid.accessGrantId ?? '—'}
              </p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Submitted By User ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                {bid.enteredByUserId ?? '—'}
              </p>
            </div>
          </div>
          {bid.auctionAccountId ? (
            <div className="mt-4">
              <Link
                href={`/activity?auctionAccountId=${encodeURIComponent(bid.auctionAccountId)}`}
                className="inline-flex items-center gap-2 text-sm font-medium text-gold hover:underline"
              >
                <KeyRound size={15} />
                View activity for this auction account
              </Link>
            </div>
          ) : null}
        </Card>

        {/* Vehicle Details (if loaded) */}
        {vehicle ? (
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Linked Vehicle</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-sm text-textSecondary">Lot Number</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{vehicle.lotNumber}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Vehicle</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Platform</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.platform.toUpperCase()}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">VIN</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{vehicle.vin ?? '—'}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Location</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.location ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Estimated Value</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}
                </p>
              </div>
            </div>
            <div className="mt-4">
              <Link
                href={`/vehicles/${vehicle.id}`}
                className="text-sm font-medium text-gold hover:underline"
              >
                View full vehicle details →
              </Link>
            </div>
          </Card>
        ) : null}
      </section>
    </AppShell>
  );
}
