'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { ArrowLeft, Car, MapPin, Calendar, DollarSign, Hash, FileText, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import type { Vehicle, VehicleStatus, Bid, PaginatedResponse } from '@/shared/types';

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

const invoiceToneMap: Record<string, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  draft: 'muted',
  issued: 'warning',
  partially_paid: 'highlight',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'muted',
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const { data, loading, error } = useGet<Vehicle>(`/vehicles/${id}`);
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>(`/bids?search=${id}&limit=50&offset=0`);

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  useEffect(() => {
    if (data) setVehicle(data);
  }, [data]);

  if (!loading && !data && !error) notFound();
  if (loading && !data) return <AppShell><PageSkeleton cards={4} rows={6} /></AppShell>;
  if (error) {
    showToast({ title: 'Unable to load purchased inventory record', description: error, variant: 'error' });
    return <AppShell><ApiFallback title="Unable to load purchased inventory record" message={error} /></AppShell>;
  }
  if (!vehicle) return null;

  const vehicleName = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || `Lot ${vehicle.lotNumber}`;
  const bids = bidsData?.data ?? [];
  const inventoryStatusLabel = vehicle.status === 'won' ? 'purchased' : vehicle.status;
  const invoiceSummary = vehicle.purchase?.invoice ?? null;
  const purchaseRecordedDate = vehicle.purchase?.createdAt
    ? formatDate.format(new Date(vehicle.purchase.createdAt))
    : vehicle.auctionDate
      ? formatDate.format(new Date(vehicle.auctionDate))
      : formatDate.format(new Date(vehicle.createdAt));

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="space-y-3">
          <Link href="/vehicles" className="inline-flex items-center gap-2 text-sm text-textSecondary hover:text-textPrimary">
            <ArrowLeft size={14} />
            Back to purchased inventory
          </Link>
          <PageHeader
            title={vehicleName}
            description={`Purchased inventory record for lot #${vehicle.lotNumber} on ${vehicle.platform.toUpperCase()}. Auction activity remains visible for reference, but this page is framed as an acquired vehicle record.`}
            actions={<StatusBadge label={inventoryStatusLabel} tone={vehicle.status === 'won' ? 'success' : statusToneMap[vehicle.status]} />}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">Inventory Status</p>
            <p className="text-2xl font-semibold text-textPrimary">{inventoryStatusLabel === 'purchased' ? 'Purchased' : inventoryStatusLabel}</p>
            <p className="text-sm text-textSecondary">This record stays in the purchased inventory view, not the live bidding queue.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">Platform</p>
            <p className="text-2xl font-semibold text-textPrimary">{vehicle.platform.toUpperCase()}</p>
            <p className="text-sm text-textSecondary">Auction source for the acquired vehicle.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">Est. Value</p>
            <p className="text-2xl font-semibold text-textPrimary">{vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}</p>
            <p className="text-sm text-textSecondary">Current estimated market value attached to this inventory record.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">Recorded</p>
            <p className="text-2xl font-semibold text-textPrimary">{purchaseRecordedDate}</p>
            <p className="text-sm text-textSecondary">Using auction date when available, otherwise the internal record creation date.</p>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Vehicle Profile</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex items-start gap-3">
              <Car size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">VIN</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.vin ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Location</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.location ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileText size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Title Code</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.titleCode ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Hash size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Odometer</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.odometer ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Auction Date</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.auctionDate ? formatDate.format(new Date(vehicle.auctionDate)) : '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <DollarSign size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Damage</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.damage ?? '—'}</p>
              </div>
            </div>
          </div>
          {vehicle.description ? (
            <div className="mt-4 rounded-lg border border-border bg-background p-3">
              <p className="text-sm text-textSecondary">Notes</p>
              <p className="mt-1 text-sm text-textPrimary">{vehicle.description}</p>
            </div>
          ) : null}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Purchase Ledger</h2>
          {vehicle.purchase ? (
            <>
              <div className="grid gap-4 md:grid-cols-4">
                <div>
                  <p className="text-sm text-textSecondary">Final Price</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">{usd.format(Number(vehicle.purchase.finalPrice))}</p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Fees</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">{usd.format(Number(vehicle.purchase.fees))}</p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Total Cost</p>
                  <p className="mt-1 text-lg font-semibold text-gold">{usd.format(Number(vehicle.purchase.totalCost))}</p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Recorded At</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">{formatDate.format(new Date(vehicle.purchase.createdAt))}</p>
                </div>
              </div>

              {invoiceSummary ? (
                <div className="mt-6 space-y-4 border-t border-border pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-textPrimary">Billing Snapshot</p>
                      <p className="text-sm text-textSecondary">Invoice totals and posted payment progress for this purchase.</p>
                    </div>
                    <StatusBadge label={invoiceSummary.status.replace(/_/g, ' ')} tone={invoiceToneMap[invoiceSummary.status] ?? 'muted'} />
                  </div>
                  <div className="grid gap-4 md:grid-cols-4 xl:grid-cols-5">
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Total</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">{usd.format(Number(invoiceSummary.total))}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Amount Paid</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">{usd.format(invoiceSummary.amountPaid)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Balance Due</p>
                      <p className="mt-1 text-lg font-semibold text-gold">{usd.format(invoiceSummary.balanceDue)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Number</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">{invoiceSummary.externalInvoiceNo ?? 'Internal draft'}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Payments Recorded</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">{invoiceSummary.paymentsCount}</p>
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Subtotal</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">{invoiceSummary.subtotal == null ? '—' : usd.format(Number(invoiceSummary.subtotal))}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Fees</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">{invoiceSummary.fees == null ? '—' : usd.format(Number(invoiceSummary.fees))}</p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Due Date</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">{invoiceSummary.dueAt ? formatDate.format(new Date(invoiceSummary.dueAt)) : 'Open'}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-textSecondary">Billing totals have not been attached to this purchase yet.</p>
              )}
            </>
          ) : (
            <p className="text-sm text-textSecondary">Purchase pricing has not been recorded yet for this inventory record.</p>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Assignment</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Inventory Record ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{vehicle.id}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Dealer ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{vehicle.dealerId}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Broker ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{vehicle.brokerId}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{vehicle.customerId}</p>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Context</h2>
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
                <ShieldCheck size={16} className="mt-0.5 text-textSecondary" />
                <div>
                  <p className="text-sm font-medium text-textPrimary">Purchased inventory view</p>
                  <p className="text-sm text-textSecondary">This record is presented as owned inventory. Live bidding workflows and broad status management are intentionally kept off this page.</p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-background p-3">
                <div>
                  <p className="text-sm font-medium text-textPrimary">Current record status</p>
                  <p className="text-sm text-textSecondary">Visible for audit context only.</p>
                </div>
                <StatusBadge label={inventoryStatusLabel} tone={vehicle.status === 'won' ? 'success' : statusToneMap[vehicle.status]} />
              </div>
            </div>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Auction Activity</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">No auction activity is attached to this purchased inventory record.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Amount', 'Status', 'Broker ID', 'Customer ID', 'Date'].map((h) => (
                      <th key={h} className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bids.map((bid) => (
                    <tr key={bid.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">{usd.format(Number(bid.amount))}</td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={bid.status === 'won' ? 'success' : bid.status === 'lost' || bid.status === 'outbid' ? 'danger' : bid.status === 'submitted' ? 'highlight' : bid.status === 'cancelled' ? 'warning' : 'muted'} />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{bid.brokerId}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{bid.customerId}</td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">{formatDate.format(new Date(bid.createdAt))}</td>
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
