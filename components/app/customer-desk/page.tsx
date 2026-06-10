'use client';

import Link from 'next/link';
import { CarFront, FileText, Gavel, UserRound } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import type { Bid, CurrentUserProfile, PaginatedResponse, Purchase, Vehicle } from '@/shared/types';

const DASHBOARD_PAGE_SIZE = 5;

const currencyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const bidStatusTone: Record<
  Bid['status'],
  'success' | 'danger' | 'warning' | 'muted' | 'highlight'
> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

const quickLinks = [
  { href: '/my-bids', label: 'Review My Bids', icon: Gavel },
  { href: '/my-vehicles', label: 'Open My Vehicles', icon: CarFront },
  { href: '/my-purchases', label: 'View My Purchases', icon: FileText },
  { href: '/profile', label: 'Manage Profile', icon: UserRound },
];

const getListQuery = () => {
  const params = new URLSearchParams();
  params.set('limit', String(DASHBOARD_PAGE_SIZE));
  params.set('offset', '0');
  return params.toString();
};

function SummaryCard({ label, value, helper }: { label: string; value: string; helper?: string }) {
  return (
    <Card className="space-y-2 p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">{label}</p>
      <p className="text-2xl font-semibold text-textPrimary">{value}</p>
      {helper ? <p className="text-sm text-textSecondary">{helper}</p> : null}
    </Card>
  );
}

export default function CustomerDeskPage() {
  const listQuery = getListQuery();
  const profileState = useGet<CurrentUserProfile>('/profile');
  const bidsState = useGet<PaginatedResponse<Bid>>(`/bids/my?${listQuery}`);
  const purchasesState = useGet<PaginatedResponse<Purchase>>(`/purchases/my?${listQuery}`);
  const vehiclesState = useGet<PaginatedResponse<Vehicle>>(`/vehicles/my?${listQuery}`);

  const loading =
    profileState.loading && bidsState.loading && purchasesState.loading && vehiclesState.loading;
  const primaryError = profileState.error;
  const customerProfile = profileState.data?.customerProfile;
  const bids = bidsState.data?.data ?? [];
  const purchases = purchasesState.data?.data ?? [];
  const vehicles = vehiclesState.data?.data ?? [];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="My Desk"
          description={
            customerProfile
              ? `Manage your bidding activity with ${customerProfile.dealer.name}. Customer code: ${customerProfile.customerCode ?? 'Not assigned'}.`
              : 'Your account snapshot, recent activity, and shortcuts.'
          }
        />

        {loading ? <PageSkeleton cards={4} rows={6} /> : null}
        {primaryError && !loading ? (
          <ApiFallback title="Unable to load your dashboard" message={primaryError} />
        ) : null}

        {!loading && !primaryError ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <SummaryCard
                label="Customer Code"
                value={customerProfile?.customerCode ?? 'Pending'}
                helper={customerProfile?.dealer.name}
              />
              <SummaryCard
                label="My Vehicles"
                value={String(vehiclesState.data?.total ?? 0)}
                helper="Vehicles currently associated with your account."
              />
              <SummaryCard
                label="My Bids"
                value={String(bidsState.data?.total ?? 0)}
                helper="Submitted and in-progress bidding activity."
              />
              <SummaryCard
                label="My Purchases"
                value={String(purchasesState.data?.total ?? 0)}
                helper="Completed purchases on your account."
              />
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
              <div className="space-y-4">
                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-textPrimary">Recent Bids</h2>
                      <p className="text-sm text-textSecondary">
                        Your most recent bidding activity.
                      </p>
                    </div>
                    <Link
                      className="text-sm font-medium text-textPrimary hover:underline"
                      href="/my-bids"
                    >
                      View all
                    </Link>
                  </div>

                  {bidsState.error ? (
                    <p className="text-sm text-red-600">{bidsState.error}</p>
                  ) : null}
                  {!bidsState.error && bids.length === 0 ? (
                    <p className="text-sm text-textSecondary">You have no bids yet.</p>
                  ) : null}

                  {!bidsState.error && bids.length > 0 ? (
                    <div className="space-y-3">
                      {bids.map((bid) => (
                        <div
                          key={bid.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3"
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-textPrimary">
                              Vehicle {bid.vehicleId}
                            </p>
                            <p className="text-xs text-textSecondary">
                              Placed {new Date(bid.createdAt).toLocaleDateString('en-US')}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <p className="text-sm font-semibold text-textPrimary">
                              {currencyFormatter.format(Number(bid.amount))}
                            </p>
                            <StatusBadge label={bid.status} tone={bidStatusTone[bid.status]} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Card>

                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-textPrimary">Recent Vehicles</h2>
                      <p className="text-sm text-textSecondary">
                        Vehicles currently tied to your account.
                      </p>
                    </div>
                    <Link
                      className="text-sm font-medium text-textPrimary hover:underline"
                      href="/my-vehicles"
                    >
                      View all
                    </Link>
                  </div>

                  {vehiclesState.error ? (
                    <p className="text-sm text-red-600">{vehiclesState.error}</p>
                  ) : null}
                  {!vehiclesState.error && vehicles.length === 0 ? (
                    <p className="text-sm text-textSecondary">
                      No vehicles are assigned to you yet.
                    </p>
                  ) : null}

                  {!vehiclesState.error && vehicles.length > 0 ? (
                    <div className="space-y-3">
                      {vehicles.map((vehicle) => (
                        <div
                          key={vehicle.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-4 py-3"
                        >
                          <div className="space-y-1">
                            <p className="text-sm font-medium text-textPrimary">
                              {vehicle.year ?? '—'} {vehicle.make ?? 'Unknown'}{' '}
                              {vehicle.model ?? ''}
                            </p>
                            <p className="text-xs text-textSecondary">Lot #{vehicle.lotNumber}</p>
                          </div>
                          <p className="text-sm capitalize text-textSecondary">{vehicle.status}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Card>
              </div>

              <div className="space-y-4">
                <Card className="space-y-4 p-4 sm:p-6">
                  <div>
                    <h2 className="text-lg font-semibold text-textPrimary">Quick Actions</h2>
                    <p className="text-sm text-textSecondary">
                      Jump straight into your main customer workflows.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {quickLinks.map(({ href, label, icon: Icon }) => (
                      <Link
                        key={href}
                        className="flex items-center justify-between rounded-lg border border-border px-4 py-3 text-sm font-medium text-textPrimary transition-colors hover:bg-background"
                        href={href}
                      >
                        <span className="flex items-center gap-3">
                          <Icon size={16} />
                          {label}
                        </span>
                        <span className="text-textSecondary">Open</span>
                      </Link>
                    ))}
                  </div>
                </Card>

                <Card className="space-y-4 p-4 sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-textPrimary">Recent Purchases</h2>
                      <p className="text-sm text-textSecondary">
                        Your latest completed purchase activity.
                      </p>
                    </div>
                    <Link
                      className="text-sm font-medium text-textPrimary hover:underline"
                      href="/my-purchases"
                    >
                      View all
                    </Link>
                  </div>

                  {purchasesState.error ? (
                    <p className="text-sm text-red-600">{purchasesState.error}</p>
                  ) : null}
                  {!purchasesState.error && purchases.length === 0 ? (
                    <p className="text-sm text-textSecondary">No purchases yet.</p>
                  ) : null}

                  {!purchasesState.error && purchases.length > 0 ? (
                    <div className="space-y-3">
                      {purchases.map((purchase) => (
                        <div
                          key={purchase.id}
                          className="rounded-lg border border-border px-4 py-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-medium text-textPrimary">
                              Vehicle {purchase.vehicleId}
                            </p>
                            <p className="text-sm font-semibold text-textPrimary">
                              {currencyFormatter.format(Number(purchase.totalCost))}
                            </p>
                          </div>
                          <p className="mt-1 text-xs text-textSecondary">
                            Purchased {new Date(purchase.createdAt).toLocaleDateString('en-US')}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </Card>
              </div>
            </div>
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
