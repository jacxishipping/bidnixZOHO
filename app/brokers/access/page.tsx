'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Key,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  ShieldX,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type { BrokerListItem, DealerOption, PaginatedResponse } from '@/shared/types';

type AccessGrantStatus = 'active' | 'suspended' | 'revoked';

type BrokerGrant = {
  id: string;
  status: AccessGrantStatus;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
  createdAt: string;
  startsAt: string | null;
  endsAt: string | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  auctionAccount: { id: string; platform: string; email: string } | null;
};

const DEFAULT_PAGE_SIZE = 10;

export default function BrokerAccessPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdminView = userRole === 'admin';

  const [brokerIdFilter, setBrokerIdFilter] = useState('');
  const [dealerIdFilter, setDealerIdFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<AccessGrantStatus | 'all'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [fetchKey, setFetchKey] = useState(0);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const pageSize = DEFAULT_PAGE_SIZE;
  const offset = (currentPage - 1) * pageSize;

  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (brokerIdFilter.trim()) params.set('brokerId', brokerIdFilter.trim());
  if (isAdminView && dealerIdFilter.trim()) params.set('dealerId', dealerIdFilter.trim());
  if (statusFilter !== 'all') params.set('status', statusFilter);

  const { data, loading, error } = useGet<PaginatedResponse<BrokerGrant>>(
    `/auction-account-access-grants?${params.toString()}&_v=${fetchKey}`,
  );
  const { data: brokersData } = useGet<PaginatedResponse<BrokerListItem>>(
    '/brokers?limit=100&offset=0',
  );
  const { data: dealersData } = useGet<PaginatedResponse<DealerOption>>(
    '/dealers?limit=100&offset=0',
  );

  const [serverTotal, setServerTotal] = useState(0);

  useEffect(() => {
    if (data) setServerTotal(data.total);
  }, [data]);

  useEffect(() => {
    if (error) showToast({ title: 'Unable to load grants', description: error, variant: 'error' });
  }, [error, showToast]);

  const grants = data?.data ?? [];
  const totalPages = getTotalPages(serverTotal, pageSize);
  const brokerOptions = brokersData?.data ?? [];
  const dealerOptions = dealersData?.data ?? [];

  const activeCount = grants.filter((g) => g.status === 'active').length;
  const suspendedCount = grants.filter((g) => g.status === 'suspended').length;
  const revokedCount = grants.filter((g) => g.status === 'revoked').length;

  const handleAction = async (grantId: string, action: 'revoke' | 'suspend' | 'reinstate') => {
    if (action === 'revoke' && !confirm('Revoke this access grant? This cannot be undone.')) return;
    setActionLoading(grantId);
    try {
      await post(`/auction-account-access-grants/${grantId}/${action}`, {});
      const pastTense = { revoke: 'revoked', suspend: 'suspended', reinstate: 'reinstated' }[
        action
      ];
      showToast({ title: `Grant ${pastTense}`, variant: 'success' });
      setFetchKey((k) => k + 1);
    } catch (err: any) {
      showToast({
        title: `Failed to ${action}`,
        description: err?.message ?? String(err),
        variant: 'error',
      });
    } finally {
      setActionLoading(null);
    }
  };

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={6} />
      </AppShell>
    );
  }

  if (error && !data) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load broker access grants" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Broker Access Management"
          description="Review and manage all auction account grants assigned through your brokers. Filter by broker or status to drill down into individual grants."
        />

        {/* Summary strip */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="flex items-center gap-4 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10">
              <ShieldCheck size={20} className="text-emerald-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-textPrimary">{activeCount}</p>
              <p className="text-sm text-textSecondary">Active (this page)</p>
            </div>
          </Card>
          <Card className="flex items-center gap-4 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10">
              <ShieldOff size={20} className="text-amber-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-textPrimary">{suspendedCount}</p>
              <p className="text-sm text-textSecondary">Suspended (this page)</p>
            </div>
          </Card>
          <Card className="flex items-center gap-4 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-500/10">
              <ShieldX size={20} className="text-rose-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-textPrimary">{revokedCount}</p>
              <p className="text-sm text-textSecondary">Revoked (this page)</p>
            </div>
          </Card>
        </div>

        <Card className="space-y-4 p-4 sm:p-6">
          {/* Filters */}
          <div className="flex flex-wrap gap-3">
            {brokerOptions.length > 0 ? (
              <FilterSelect
                label="Broker"
                value={brokerIdFilter}
                onChange={(e) => {
                  setBrokerIdFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-48"
              >
                <option value="">All brokers</option>
                {brokerOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.user.name} ({b.brokerCode})
                  </option>
                ))}
              </FilterSelect>
            ) : (
              <Input
                placeholder="Filter by broker ID"
                value={brokerIdFilter}
                onChange={(e) => {
                  setBrokerIdFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-48"
              />
            )}
            {isAdminView &&
              (dealerOptions.length > 0 ? (
                <FilterSelect
                  label="Dealer"
                  value={dealerIdFilter}
                  onChange={(e) => {
                    setDealerIdFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-48"
                >
                  <option value="">All dealers</option>
                  {dealerOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </FilterSelect>
              ) : (
                <Input
                  placeholder="Filter by dealer ID"
                  value={dealerIdFilter}
                  onChange={(e) => {
                    setDealerIdFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-48"
                />
              ))}
            <FilterSelect
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as AccessGrantStatus | 'all');
                setCurrentPage(1);
              }}
              className="w-36"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="revoked">Revoked</option>
            </FilterSelect>
          </div>

          {/* Grants table */}
          {grants.length === 0 ? (
            <p className="rounded-lg border border-border bg-background px-4 py-8 text-center text-sm text-textSecondary">
              No grants match the current filters.
            </p>
          ) : (
            <div className="space-y-3">
              {grants.map((grant) => (
                <div
                  key={grant.id}
                  className="rounded-lg border border-border bg-background p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      {/* Customer */}
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Users size={14} className="shrink-0 text-textSecondary" />
                        {grant.customer ? (
                          <Link
                            href={`/customers/${grant.customer.id}`}
                            className="truncate text-textPrimary hover:underline"
                          >
                            {grant.customer.user.name}
                            {grant.customer.customerCode && (
                              <span className="ml-1 text-xs text-textSecondary">
                                ({grant.customer.customerCode})
                              </span>
                            )}
                          </Link>
                        ) : (
                          <span className="text-textSecondary">Unknown customer</span>
                        )}
                      </div>
                      {/* Account */}
                      <div className="flex items-center gap-2 text-sm text-textSecondary">
                        <Key size={14} className="shrink-0" />
                        {grant.auctionAccount
                          ? `${grant.auctionAccount.platform.toUpperCase()} — ${grant.auctionAccount.email}`
                          : 'Unknown account'}
                      </div>
                      {/* Permission flags */}
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {grant.canPlacePreBids && (
                          <Badge tone="muted" className="text-xs">
                            Pre-bids
                          </Badge>
                        )}
                        {grant.canPlaceLiveBids && (
                          <Badge tone="muted" className="text-xs">
                            Live bids
                          </Badge>
                        )}
                        {grant.canViewInvoices && (
                          <Badge tone="muted" className="text-xs">
                            Invoices
                          </Badge>
                        )}
                        {grant.canViewPayments && (
                          <Badge tone="muted" className="text-xs">
                            Payments
                          </Badge>
                        )}
                        {grant.hideMaxBidFromCustomer && (
                          <Badge tone="warning" className="text-xs">
                            Max-bid hidden
                          </Badge>
                        )}
                        {grant.requireLogoutCode && (
                          <Badge tone="warning" className="text-xs">
                            Logout code
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Status + actions */}
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {grant.status === 'active' ? (
                        <ShieldCheck size={16} className="text-emerald-400" />
                      ) : grant.status === 'suspended' ? (
                        <ShieldOff size={16} className="text-amber-400" />
                      ) : (
                        <ShieldX size={16} className="text-rose-400" />
                      )}
                      <span
                        className={`text-xs font-medium capitalize ${grant.status === 'active' ? 'text-emerald-400' : grant.status === 'suspended' ? 'text-amber-400' : 'text-rose-400'}`}
                      >
                        {grant.status}
                      </span>
                      {grant.status === 'active' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 text-xs"
                            disabled={actionLoading === grant.id}
                            onClick={() => handleAction(grant.id, 'suspend')}
                          >
                            Suspend
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
                            disabled={actionLoading === grant.id}
                            onClick={() => handleAction(grant.id, 'revoke')}
                          >
                            Revoke
                          </Button>
                        </>
                      )}
                      {grant.status === 'suspended' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-emerald-500/50 text-xs text-emerald-400 hover:bg-emerald-500/10"
                            disabled={actionLoading === grant.id}
                            onClick={() => handleAction(grant.id, 'reinstate')}
                          >
                            <RefreshCw size={10} className="mr-1" />
                            Reinstate
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
                            disabled={actionLoading === grant.id}
                            onClick={() => handleAction(grant.id, 'revoke')}
                          >
                            Revoke
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {(grant.startsAt || grant.endsAt) && (
                    <p className="mt-2 text-xs text-textSecondary">
                      {grant.startsAt && `From ${new Date(grant.startsAt).toLocaleDateString()} `}
                      {grant.endsAt && `· Expires ${new Date(grant.endsAt).toLocaleDateString()}`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-4 pt-2">
              <p className="text-sm text-textSecondary">
                {serverTotal} total · page {currentPage} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => p - 1)}
                >
                  <ChevronLeft size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => p + 1)}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          )}
        </Card>

        <p className="text-xs text-textSecondary">
          To create new grants, go to{' '}
          <Link href="/auction-accounts" className="underline hover:text-textPrimary">
            Auction Accounts
          </Link>{' '}
          and open an account.
        </p>
      </section>
    </AppShell>
  );
}
