'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, ArrowRight, Gavel, Key, ShieldCheck, Trophy, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import { useToast } from '@/components/ui/toast-provider';
import type { PaginatedResponse } from '@/shared/types';

type BidStatus = 'pending' | 'submitted' | 'outbid' | 'won' | 'lost' | 'cancelled';

type Bid = {
  id: string;
  amount: number | string | null;
  vehicleId: string;
  status: BidStatus;
  createdAt: string;
  approvedAmount: number | string | null;
  vehicle: { lotNumber: string; year: number | null; make: string | null; model: string | null };
  customer: { id: string; name: string } | null;
};

type GrantStatus = 'active' | 'suspended' | 'revoked';

type GrantSummary = {
  id: string;
  status: GrantStatus;
  endsAt: string | null;
  requireLogoutCode: boolean;
  customer: { id: string; user: { name: string }; customerCode: string | null } | null;
  auctionAccount: { platform: string; email: string } | null;
};

type CustomerItem = {
  id: string;
  customerCode: string | null;
  user: { name: string; email: string };
};

const usd = new Intl.NumberFormat('en-US', {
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

const platformLabel: Record<string, string> = { copart: 'Copart', iaai: 'IAAI' };

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export default function BrokerControlCenterPage() {
  const { showToast } = useToast();
  const [reviewVersion, setReviewVersion] = useState(0);
  const [reviewingBidId, setReviewingBidId] = useState<string | null>(null);
  const {
    data: bidsResponse,
    loading: bidsLoading,
    error: bidsError,
  } = useGet<PaginatedResponse<Bid>>('/bids?limit=100&offset=0', [reviewVersion]);
  const {
    data: grantsResponse,
    loading: grantsLoading,
    error: grantsError,
  } = useGet<PaginatedResponse<GrantSummary>>(
    '/auction-account-access-grants?status=active&limit=50&offset=0',
  );
  const {
    data: customersResponse,
    loading: customersLoading,
    error: customersError,
  } = useGet<PaginatedResponse<CustomerItem>>('/customers?limit=100&offset=0');

  const loading = bidsLoading || grantsLoading || customersLoading;
  const error = bidsError ?? grantsError ?? customersError;

  if (loading && !bidsResponse && !grantsResponse && !customersResponse) {
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  }

  if (error && !bidsResponse && !grantsResponse) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load control center" message={error} />
      </AppShell>
    );
  }

  const bids = bidsResponse?.data ?? [];
  const grants = grantsResponse?.data ?? [];
  const customers = customersResponse?.data ?? [];

  const activeGrants = grantsResponse?.total ?? grants.length;
  const totalCustomers = customersResponse?.total ?? customers.length;
  const openBids = bids.filter(
    (b) => b.status === 'pending' || b.status === 'submitted' || b.status === 'outbid',
  ).length;
  const wonBids = bids.filter((b) => b.status === 'won').length;

  const now = Date.now();
  const expiringSoon = grants.filter(
    (g) =>
      g.endsAt &&
      new Date(g.endsAt).getTime() - now < SEVEN_DAYS_MS &&
      new Date(g.endsAt).getTime() > now,
  );
  const requireLogout = grants.filter((g) => g.requireLogoutCode);

  const recentBids = [...bids]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);
  const pendingApprovals = bids.filter(
    (bid) => bid.status === 'pending' && bid.approvedAmount == null,
  );

  const reviewCustomerRequest = async (bid: Bid, approved: boolean) => {
    setReviewingBidId(bid.id);
    try {
      await patch(`/bids/${bid.id}/approval`, { approved });
      setReviewVersion((current) => current + 1);
      showToast({
        title: approved ? 'Bid approved' : 'Bid rejected',
        description: `Lot ${bid.vehicle.lotNumber} has been ${approved ? 'approved' : 'rejected'}.`,
        variant: approved ? 'success' : 'info',
      });
    } catch (reviewError) {
      showToast({
        title: 'Review failed',
        description: reviewError instanceof Error ? reviewError.message : 'Unable to review bid.',
        variant: 'error',
      });
    } finally {
      setReviewingBidId(null);
    }
  };

  const statItems = [
    {
      label: 'Active Grants',
      value: activeGrants,
      icon: Key,
      href: '/auction-accounts/assignments',
      accent: 'text-gold',
    },
    {
      label: 'Customers',
      value: totalCustomers,
      icon: Users,
      href: '/customers',
      accent: 'text-textSecondary',
    },
    { label: 'Open Bids', value: openBids, icon: Gavel, href: '/bids', accent: 'text-amber-400' },
    { label: 'Won Bids', value: wonBids, icon: Trophy, href: '/bids', accent: 'text-emerald-400' },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Control Center"
          description="Manage your auction access grants, monitor bids, and serve your customers."
          actions={
            <div className="flex gap-2">
              <Link href="/bids?status=pending">
                <Button variant="outline" size="sm" className="gap-2">
                  <Gavel size={15} />
                  Review Requests{pendingApprovals.length ? ` (${pendingApprovals.length})` : ''}
                </Button>
              </Link>
              <Link href="/vehicle-search">
                <Button variant="outline" size="sm">
                  Search Vehicles
                </Button>
              </Link>
              <Link href="/auction-accounts/assignments">
                <Button size="sm">Assignments</Button>
              </Link>
            </div>
          }
        />

        {/* Stat cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {statItems.map((stat) => {
            const Icon = stat.icon;
            return (
              <Link key={stat.label} href={stat.href}>
                <Card className="cursor-pointer space-y-3 p-4 transition-colors hover:border-gold/40 sm:p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-textSecondary">{stat.label}</span>
                    <Icon size={16} className={stat.accent} />
                  </div>
                  <p className="text-2xl font-semibold tracking-tight">{stat.value}</p>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Alerts */}
        {(expiringSoon.length > 0 || requireLogout.length > 0) && (
          <div className="space-y-2">
            {expiringSoon.length > 0 && (
              <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-400">
                <AlertTriangle size={16} className="shrink-0" />
                <span>
                  <strong>{expiringSoon.length}</strong> access grant
                  {expiringSoon.length !== 1 ? 's' : ''} expiring within 7 days.
                </span>
                <Link
                  href="/auction-accounts/assignments"
                  className="ml-auto shrink-0 underline underline-offset-2"
                >
                  Review
                </Link>
              </div>
            )}
            {requireLogout.length > 0 && (
              <div className="flex items-center gap-3 rounded-lg border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-gold">
                <ShieldCheck size={16} className="shrink-0" />
                <span>
                  <strong>{requireLogout.length}</strong> customer
                  {requireLogout.length !== 1 ? 's' : ''} require
                  {requireLogout.length === 1 ? 's' : ''} a logout code.
                </span>
              </div>
            )}
          </div>
        )}

        {pendingApprovals.length > 0 ? (
          <Card className="space-y-4 border-gold/40 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Customer Bid Requests</h2>
                <p className="text-sm text-textSecondary">
                  Review requests before they enter approved bid handling.
                </p>
              </div>
              <Badge tone="warning">{pendingApprovals.length} awaiting review</Badge>
            </div>
            <ul className="space-y-2">
              {pendingApprovals.slice(0, 5).map((bid) => {
                const vehicleLabel =
                  [bid.vehicle.year, bid.vehicle.make, bid.vehicle.model]
                    .filter(Boolean)
                    .join(' ') || `Lot ${bid.vehicle.lotNumber}`;
                return (
                  <li
                    key={bid.id}
                    className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-textPrimary">
                        {vehicleLabel} - Lot {bid.vehicle.lotNumber}
                      </p>
                      <p className="mt-1 text-xs text-textSecondary">
                        {bid.customer?.name ?? 'Customer'} requested{' '}
                        {bid.amount == null
                          ? 'an undisclosed amount'
                          : usd.format(Number(bid.amount))}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        onClick={() => void reviewCustomerRequest(bid, true)}
                        disabled={reviewingBidId === bid.id}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void reviewCustomerRequest(bid, false)}
                        disabled={reviewingBidId === bid.id}
                      >
                        Reject
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {pendingApprovals.length > 5 ? (
              <Link
                href="/bids?status=pending"
                className="inline-flex text-sm text-gold hover:underline"
              >
                Review all pending requests
              </Link>
            ) : null}
          </Card>
        ) : null}

        <div className="grid gap-6 xl:grid-cols-2">
          {/* Active grants */}
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Active Grants</h2>
              <Link
                href="/auction-accounts/assignments"
                className="text-sm text-textSecondary underline-offset-4 hover:underline"
              >
                Manage
              </Link>
            </div>
            {grants.length === 0 ? (
              <p className="text-sm text-textSecondary">
                No active access grants.{' '}
                <Link
                  href="/auction-accounts/assignments"
                  className="text-gold underline-offset-2 hover:underline"
                >
                  Set one up
                </Link>
                .
              </p>
            ) : (
              <ul className="space-y-2">
                {grants.slice(0, 5).map((grant) => (
                  <li
                    key={grant.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-textPrimary">
                          {grant.customer?.user.name ?? 'Global'}
                        </p>
                        {grant.customer?.customerCode && (
                          <span className="font-mono text-xs text-textSecondary">
                            #{grant.customer.customerCode}
                          </span>
                        )}
                        {grant.requireLogoutCode && (
                          <Badge tone="warning" className="text-xs">
                            Logout code
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-textSecondary">
                        {grant.auctionAccount
                          ? `${platformLabel[grant.auctionAccount.platform] ?? grant.auctionAccount.platform} — ${grant.auctionAccount.email}`
                          : 'Unknown account'}
                      </p>
                    </div>
                    <div className="ml-3 flex flex-col items-end gap-1">
                      <StatusBadge label={grant.status} tone="success" />
                      {grant.endsAt && (
                        <span
                          className={`text-xs ${new Date(grant.endsAt).getTime() - now < SEVEN_DAYS_MS ? 'text-amber-400' : 'text-textSecondary'}`}
                        >
                          Expires {new Date(grant.endsAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
                {grants.length > 5 && (
                  <li className="pt-1 text-center">
                    <Link
                      href="/auction-accounts/assignments"
                      className="inline-flex items-center gap-1 text-xs text-textSecondary hover:text-textPrimary"
                    >
                      +{grants.length - 5} more grants <ArrowRight size={12} />
                    </Link>
                  </li>
                )}
              </ul>
            )}
          </Card>

          {/* Recent bids */}
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Recent Bids</h2>
              <Link
                href="/bids"
                className="text-sm text-textSecondary underline-offset-4 hover:underline"
              >
                See all
              </Link>
            </div>
            {recentBids.length === 0 ? (
              <p className="text-sm text-textSecondary">No bids placed yet.</p>
            ) : (
              <ul className="space-y-2">
                {recentBids.map((bid) => (
                  <li
                    key={bid.id}
                    className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-textPrimary">
                        Vehicle {bid.vehicleId.slice(0, 8)}
                      </p>
                      <p className="mt-0.5 text-xs text-textSecondary">
                        {new Date(bid.createdAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="text-right">
                      {bid.amount !== null ? (
                        <p className="text-sm font-medium text-textPrimary">
                          {usd.format(Number(bid.amount))}
                        </p>
                      ) : (
                        <p className="text-xs italic text-textSecondary">Hidden</p>
                      )}
                      <StatusBadge label={bid.status} tone={bidToneMap[bid.status]} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Quick actions */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Quick Actions</h2>
          <div className="flex flex-wrap gap-2">
            <Link href="/auction-accounts/assignments">
              <Button variant="outline" size="sm">
                Manage Assignments
              </Button>
            </Link>
            <Link href="/customers">
              <Button variant="outline" size="sm">
                View Customers
              </Button>
            </Link>
            <Link href="/bids">
              <Button variant="outline" size="sm">
                Place a Bid
              </Button>
            </Link>
            <Link href="/vehicle-search">
              <Button variant="outline" size="sm">
                Search Vehicles
              </Button>
            </Link>
            <Link href="/watchlist">
              <Button variant="outline" size="sm">
                My Watchlist
              </Button>
            </Link>
            <Link href="/invoices">
              <Button variant="outline" size="sm">
                Invoices
              </Button>
            </Link>
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
