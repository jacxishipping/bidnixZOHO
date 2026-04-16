'use client';

import Link from 'next/link';
import { CarFront, Clock3, Gavel, Trophy } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import type { PaginatedResponse } from '@/lib/pagination';

type BidStatus = 'pending' | 'submitted' | 'outbid' | 'won' | 'lost' | 'cancelled';
type VehicleStatus = 'watching' | 'bidding' | 'won' | 'lost';

type Bid = {
  id: string;
  amount: number | string;
  vehicleId: string;
  status: BidStatus;
  createdAt: string;
};

type Vehicle = {
  id: string;
  lotNumber: string;
  status: VehicleStatus;
  platform: 'copart' | 'iaai';
  createdAt: string;
};

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const bidToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

const vehicleToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

const statIcons = [CarFront, Clock3, Gavel, Trophy];

export default function BrokerDashboardPage() {
  const {
    data: bidsResponse,
    loading: bidsLoading,
    error: bidsError,
  } = useGet<PaginatedResponse<Bid>>('/bids?limit=100&offset=0');
  const {
    data: vehiclesResponse,
    loading: vehiclesLoading,
    error: vehiclesError,
  } = useGet<PaginatedResponse<Vehicle>>('/vehicles?limit=100&offset=0');

  if ((bidsLoading || vehiclesLoading) && !bidsResponse && !vehiclesResponse) {
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  }

  const error = bidsError ?? vehiclesError;

  if (error) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load broker dashboard" message={error} />
      </AppShell>
    );
  }

  const bids = bidsResponse?.data ?? [];
  const vehicles = vehiclesResponse?.data ?? [];

  const activeVehicles = vehicles.filter((vehicle) => vehicle.status === 'watching' || vehicle.status === 'bidding').length;
  const openBids = bids.filter((bid) => bid.status === 'pending' || bid.status === 'submitted' || bid.status === 'outbid').length;
  const wonBids = bids.filter((bid) => bid.status === 'won').length;

  const recentBids = [...bids]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 5);

  const recentVehicles = [...vehicles]
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
    .slice(0, 5);

  const statItems = [
    { label: 'Assigned vehicles', value: vehicles.length },
    { label: 'Active auctions', value: activeVehicles },
    { label: 'Open bids', value: openBids },
    { label: 'Won bids', value: wonBids },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Broker Dashboard"
          description="Track your assigned inventory and recent bidding activity."
          actions={
            <div className="flex gap-2">
              <Link href="/bids" className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-textPrimary transition-colors hover:bg-background">
                View bids
              </Link>
              <Link href="/vehicles" className="inline-flex items-center justify-center rounded-lg bg-textPrimary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-black">
                View vehicles
              </Link>
            </div>
          }
        />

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
                <p className="text-2xl font-semibold tracking-tight">{stat.value}</p>
              </Card>
            );
          })}
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Recent bids</h2>
              <Link href="/bids" className="text-sm text-textSecondary underline-offset-4 hover:underline">
                See all
              </Link>
            </div>

            <div className="space-y-3">
              {recentBids.length ? (
                recentBids.map((bid) => (
                  <div key={bid.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3">
                    <div>
                      <p className="font-medium text-textPrimary">Vehicle {bid.vehicleId.slice(0, 8)}</p>
                      <p className="text-sm text-textSecondary">
                        {new Date(bid.createdAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-textPrimary">{currencyFormatter.format(Number(bid.amount))}</p>
                      <StatusBadge label={bid.status} tone={bidToneMap[bid.status]} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-textSecondary">No bid activity yet.</p>
              )}
            </div>
          </Card>

          <Card className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Assigned vehicles</h2>
              <Link href="/vehicles" className="text-sm text-textSecondary underline-offset-4 hover:underline">
                See all
              </Link>
            </div>

            <div className="space-y-3">
              {recentVehicles.length ? (
                recentVehicles.map((vehicle) => (
                  <div key={vehicle.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-4 py-3">
                    <div>
                      <p className="font-medium text-textPrimary">Lot {vehicle.lotNumber}</p>
                      <p className="text-sm uppercase text-textSecondary">{vehicle.platform}</p>
                    </div>
                    <StatusBadge label={vehicle.status} tone={vehicleToneMap[vehicle.status]} />
                  </div>
                ))
              ) : (
                <p className="text-sm text-textSecondary">No vehicles assigned yet.</p>
              )}
            </div>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}