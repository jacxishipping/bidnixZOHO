'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Key,
  ShieldCheck,
  ShieldOff,
  ShieldX,
  UserRound,
  RefreshCw,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type { PaginatedResponse } from '@/shared/types';

type AccessGrantStatus = 'active' | 'suspended' | 'revoked';

type GrantListItem = {
  id: string;
  status: AccessGrantStatus;
  startsAt: string | null;
  endsAt: string | null;
  canViewLiveBids: boolean;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideAuctionCredentials: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
  createdAt: string;
  auctionAccount: { id: string; platform: string; email: string } | null;
  broker: { id: string; brokerCode: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

type AssignmentMatrix = Array<{
  dealer: { id: string; name: string };
  accounts: Array<{ id: string; platform: string; status: string }>;
  members: Array<{
    id: string;
    name: string;
    role: 'broker' | 'customer';
    grants: Array<{
      accountId: string;
      canPlacePreBids: boolean;
      canPlaceLiveBids: boolean;
      canViewInvoices: boolean;
      canViewPayments: boolean;
    }>;
  }>;
}>;

const DEFAULT_PAGE_SIZE = 12;

const statusToneMap: Record<AccessGrantStatus, 'success' | 'warning' | 'danger'> = {
  active: 'success',
  suspended: 'warning',
  revoked: 'danger',
};

const statusOptions: Array<{ value: AccessGrantStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'revoked', label: 'Revoked' },
];

const platformLabel: Record<string, string> = { copart: 'Copart', iaai: 'IAAI' };

export default function AssignmentsPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const canManage = userRole === 'admin' || userRole === 'dealer' || userRole === 'broker';
  const canViewMatrix = userRole === 'admin' || userRole === 'dealer';

  const [statusFilter, setStatusFilter] = useState<AccessGrantStatus | 'all'>('active');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [grants, setGrants] = useState<GrantListItem[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [fetchKey, setFetchKey] = useState(0);

  const offset = (currentPage - 1) * pageSize;
  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  if (statusFilter !== 'all') params.set('status', statusFilter);

  const { data, loading, error } = useGet<PaginatedResponse<GrantListItem>>(
    `/auction-account-access-grants?${params.toString()}`,
    [fetchKey],
  );
  const { data: matrix } = useGet<AssignmentMatrix>(
    canViewMatrix ? '/auction-account-access-grants/matrix' : null,
    [fetchKey],
  );

  useEffect(() => {
    if (data) {
      setGrants(data.data);
      setServerTotal(data.total);
    }
  }, [data]);

  useEffect(() => {
    if (error)
      showToast({ title: 'Failed to load assignments', description: error, variant: 'error' });
  }, [error, showToast]);

  const handleAction = async (grantId: string, action: 'revoke' | 'suspend' | 'reinstate') => {
    const completedLabels: Record<string, string> = {
      revoke: 'revoked',
      suspend: 'suspended',
      reinstate: 'reinstated',
    };
    if (action === 'revoke' && !confirm(`Revoke this access grant? This action cannot be undone.`))
      return;
    setActionLoading(grantId);
    try {
      await post(`/auction-account-access-grants/${grantId}/${action}`, {});
      showToast({ title: `Grant ${completedLabels[action]}`, variant: 'success' });
      setFetchKey((k) => k + 1);
    } catch (err: any) {
      showToast({
        title: `Failed to ${action} grant`,
        description: err?.message ?? String(err),
        variant: 'error',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const totalPages = getTotalPages(serverTotal, pageSize);

  if (loading && grants.length === 0) {
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={6} />
      </AppShell>
    );
  }

  if (error && grants.length === 0) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load assignments" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm text-textSecondary">
            <Link
              href="/auction-accounts"
              className="inline-flex items-center gap-1 hover:text-textPrimary"
            >
              <ArrowLeft size={14} /> Auction Accounts
            </Link>
          </div>
          <PageHeader
            title="Account Assignments"
            description="Manage which brokers and customers can access each auction account, and control their permissions."
          />
        </div>

        {/* Summary strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Card className="flex items-center gap-3 p-4">
            <ShieldCheck size={20} className="shrink-0 text-emerald-400" />
            <div>
              <p className="text-xs text-textSecondary">Active</p>
              <p className="text-xl font-semibold text-emerald-400">
                {statusFilter === 'active' ? serverTotal : '—'}
              </p>
            </div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <AlertTriangle size={20} className="shrink-0 text-amber-400" />
            <div>
              <p className="text-xs text-textSecondary">Suspended</p>
              <p className="text-xl font-semibold text-amber-400">
                {statusFilter === 'suspended' ? serverTotal : '—'}
              </p>
            </div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <ShieldX size={20} className="shrink-0 text-rose-400" />
            <div>
              <p className="text-xs text-textSecondary">Revoked</p>
              <p className="text-xl font-semibold text-rose-400">
                {statusFilter === 'revoked' ? serverTotal : '—'}
              </p>
            </div>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AccessGrantStatus | 'all');
              setCurrentPage(1);
            }}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="revoked">Revoked</option>
          </FilterSelect>
          <span className="text-sm text-textSecondary">
            {serverTotal} grant{serverTotal !== 1 ? 's' : ''}
          </span>
        </div>

        {matrix?.map((dealerMatrix) => (
          <Card key={dealerMatrix.dealer.id} className="p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Access Matrix</h2>
                <p className="text-sm text-textSecondary">{dealerMatrix.dealer.name}</p>
              </div>
              <span className="text-sm text-textSecondary">
                {dealerMatrix.members.length} team members
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    <th className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">
                      Team member
                    </th>
                    {dealerMatrix.accounts.map((account) => (
                      <th
                        key={account.id}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {platformLabel[account.platform] ?? account.platform}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dealerMatrix.members.map((member) => (
                    <tr key={member.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3">
                        <p className="font-medium text-textPrimary">{member.name}</p>
                        <p className="text-xs capitalize text-textSecondary">{member.role}</p>
                      </td>
                      {dealerMatrix.accounts.map((account) => {
                        const grant = member.grants.find((item) => item.accountId === account.id);
                        return (
                          <td key={account.id} className="border-b border-border px-3 py-3">
                            {grant ? (
                              <div className="flex flex-wrap gap-1">
                                {grant.canPlacePreBids ? <Badge tone="muted">Pre</Badge> : null}
                                {grant.canPlaceLiveBids ? <Badge tone="muted">Live</Badge> : null}
                                {grant.canViewInvoices ? (
                                  <Badge tone="muted">Invoices</Badge>
                                ) : null}
                                {grant.canViewPayments ? (
                                  <Badge tone="muted">Payments</Badge>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-textSecondary">No access</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}

        {/* Grant cards */}
        <div className="space-y-3">
          {grants.length === 0 ? (
            <Card className="p-8 text-center text-sm text-textSecondary">
              No access grants found for the selected filter.
            </Card>
          ) : (
            grants.map((grant) => {
              const assigneeName = grant.customer?.user.name ?? grant.broker?.user.name ?? 'Global';
              const assigneeCode = grant.customer?.customerCode ?? grant.broker?.brokerCode ?? null;
              const assigneeType = grant.customer ? 'customer' : grant.broker ? 'broker' : 'global';
              const assigneeHref = grant.customer
                ? `/customers/${grant.customer.id}`
                : grant.broker
                  ? `/brokers/${grant.broker.id}`
                  : null;

              return (
                <Card key={grant.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    {/* Left: assignee + account */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <UserRound size={16} className="shrink-0 text-textSecondary" />
                        {assigneeHref ? (
                          <Link href={assigneeHref} className="font-medium hover:text-gold">
                            {assigneeName}
                          </Link>
                        ) : (
                          <span className="font-medium">{assigneeName}</span>
                        )}
                        {assigneeCode && (
                          <span className="font-mono text-xs text-textSecondary">
                            #{assigneeCode}
                          </span>
                        )}
                        <Badge tone="muted" className="text-xs capitalize">
                          {assigneeType}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-textSecondary">
                        <Key size={14} className="shrink-0" />
                        <span>
                          {grant.auctionAccount
                            ? `${platformLabel[grant.auctionAccount.platform] ?? grant.auctionAccount.platform} — ${grant.auctionAccount.email}`
                            : 'Unknown account'}
                        </span>
                      </div>
                    </div>

                    {/* Right: status + permissions + actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={statusToneMap[grant.status]} label={grant.status} />

                      <div className="hidden flex-wrap gap-1 md:flex">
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
                        {grant.hideMaxBidFromCustomer && (
                          <Badge tone="warning" className="text-xs">
                            Max-bid hidden
                          </Badge>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex gap-1">
                          {grant.status === 'active' && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs"
                                disabled={actionLoading === grant.id}
                                onClick={() => handleAction(grant.id, 'suspend')}
                              >
                                Suspend
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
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
                                className="h-7 border-emerald-500/50 text-xs text-emerald-400 hover:bg-emerald-500/10"
                                disabled={actionLoading === grant.id}
                                onClick={() => handleAction(grant.id, 'reinstate')}
                              >
                                <RefreshCw size={12} className="mr-1" /> Reinstate
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
                                disabled={actionLoading === grant.id}
                                onClick={() => handleAction(grant.id, 'revoke')}
                              >
                                Revoke
                              </Button>
                            </>
                          )}
                          {grant.status === 'revoked' && (
                            <span className="text-xs italic text-textSecondary">Revoked</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Dates + extra flags */}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-textSecondary">
                    <span>
                      Created {formatDistanceToNow(new Date(grant.createdAt), { addSuffix: true })}
                    </span>
                    {grant.startsAt && (
                      <span>Starts {new Date(grant.startsAt).toLocaleDateString()}</span>
                    )}
                    {grant.endsAt && (
                      <span>Expires {new Date(grant.endsAt).toLocaleDateString()}</span>
                    )}
                    {grant.hideAuctionCredentials && (
                      <span className="text-amber-400">Credentials hidden</span>
                    )}
                    {grant.requireLogoutCode && (
                      <span className="text-amber-400">Logout code required</span>
                    )}
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => p - 1)}
            >
              <ChevronLeft size={16} />
            </Button>
            <span className="text-sm text-textSecondary">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        )}

        {/* Link to add a new grant */}
        {canManage && (
          <div className="border-t border-border pt-4">
            <p className="text-sm text-textSecondary">
              To create a new assignment, go to{' '}
              <Link href="/auction-accounts" className="text-gold hover:underline">
                Auction Accounts
              </Link>{' '}
              and use the Manage Access button on any account.
            </p>
          </div>
        )}
      </section>
    </AppShell>
  );
}
