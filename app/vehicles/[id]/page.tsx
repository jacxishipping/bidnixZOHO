'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { ArrowLeft, Car, Edit2, Loader2, MapPin, Calendar, DollarSign, Hash, FileText } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FilterSelect } from '@/components/shared/filter-select';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import type { Vehicle, VehicleStatus, Bid, PaginatedResponse } from '@/shared/types';

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

const statusOptions: VehicleStatus[] = ['watching', 'bidding', 'won', 'lost'];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [updatingStatus, setUpdatingStatus] = useState(false);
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

  const onStatusChange = async (status: VehicleStatus) => {
    if (!vehicle) return;
    setUpdatingStatus(true);
    try {
      const updated = await patch<Vehicle, { status: VehicleStatus }>(`/vehicles/${vehicle.id}`, { status });
      setVehicle(updated);
      showToast({ title: 'Status updated', description: `Vehicle is now ${updated.status}.`, variant: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update status.';
      showToast({ title: 'Update failed', description: message, variant: 'error' });
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (!loading && !data && !error) notFound();
  if (loading && !data) return <AppShell><PageSkeleton cards={4} rows={6} /></AppShell>;
  if (error) return <AppShell><ApiFallback title="Unable to load vehicle" message={error} /></AppShell>;
  if (!vehicle) return null;

  const vehicleName = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || `Lot ${vehicle.lotNumber}`;
  const bids = bidsData?.data ?? [];

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="space-y-2">
          <Link href="/vehicles" className="inline-flex items-center gap-2 text-sm text-textSecondary hover:text-textPrimary">
            <ArrowLeft size={14} />
            Back to vehicles
          </Link>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-semibold">{vehicleName}</h1>
              <p className="text-sm text-textSecondary">Lot #{vehicle.lotNumber} &middot; {vehicle.platform.toUpperCase()}</p>
            </div>
            <StatusBadge label={vehicle.status} tone={statusToneMap[vehicle.status]} />
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Platform</p>
            <p className="text-2xl font-semibold">{vehicle.platform.toUpperCase()}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Est. Value</p>
            <p className="text-2xl font-semibold">{vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Total Bids</p>
            <p className="text-2xl font-semibold">{bids.length}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Added</p>
            <p className="text-2xl font-semibold">{formatDate.format(new Date(vehicle.createdAt))}</p>
          </Card>
        </div>

        {/* Vehicle Details */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Vehicle Details</h2>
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
              <p className="text-sm text-textSecondary">Description</p>
              <p className="mt-1 text-sm text-textPrimary">{vehicle.description}</p>
            </div>
          ) : null}
        </Card>

        {/* IDs & Update Status */}
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Associations</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Vehicle ID</p>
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
            <h2 className="mb-4 text-base font-semibold">Update Status</h2>
            <div className="flex items-end gap-3">
              <FilterSelect label="Vehicle status" value={vehicle.status} onChange={(e) => void onStatusChange(e.target.value as VehicleStatus)}>
                {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </FilterSelect>
              {updatingStatus ? <Loader2 className="h-5 w-5 animate-spin text-textSecondary" /> : null}
            </div>
          </Card>
        </div>

        {/* Bid History */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Bid History</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">No bids have been placed on this vehicle.</p>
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
