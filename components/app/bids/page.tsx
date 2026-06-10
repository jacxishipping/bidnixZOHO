'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { BulkActionsBar } from '@/components/shared/bulk-actions-bar';
import { exportToCsv } from '@/lib/export-csv';
import { useDebounce } from '@/hooks/useDebounce';
import { Card } from '@/components/ui/card';
import { FilterSelect } from '@/components/shared/filter-select';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { patch, post } from '@/lib/api';
import { useGet } from '@/hooks/useApi';
import { useToast } from '@/components/ui/toast-provider';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { getTotalPages } from '@/lib/pagination';
import type { Bid, BidStatus, CreateBidPayload, PaginatedResponse } from '@/shared/types';
import { useAuthStore } from '@/store/auth-store';

const DEFAULT_PAGE_SIZE = 10;

const statusOptions: BidStatus[] = ['pending', 'submitted', 'outbid', 'won', 'lost', 'cancelled'];
const currencyFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const statusToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

export default function BidsPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const canManageBids = userRole === 'dealer' || userRole === 'broker';
  const showDealerFilters = userRole === 'dealer';
  const showBrokerFilter = userRole === 'dealer';
  const [dealerId, setDealerId] = useState('');
  const [brokerIdFilter, setBrokerIdFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BidStatus>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bids, setBids] = useState<Bid[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [serverTotal, setServerTotal] = useState(0);

  const [formState, setFormState] = useState<CreateBidPayload>({
    amount: 0,
    vehicleId: '',
    brokerId: '',
    customerId: '',
    status: 'pending',
  });

  const debouncedSearch = useDebounce(searchQuery);

  const queryParams = new URLSearchParams();
  if (dealerId.trim()) queryParams.set('dealerId', dealerId.trim());
  if (brokerIdFilter.trim()) queryParams.set('brokerId', brokerIdFilter.trim());
  if (debouncedSearch.trim()) queryParams.set('search', debouncedSearch.trim());
  if (statusFilter !== 'all') queryParams.set('status', statusFilter);
  queryParams.set('limit', String(pageSize));
  queryParams.set('offset', String((currentPage - 1) * pageSize));

  const query = queryParams.toString();
  const { data, loading, error } = useGet<PaginatedResponse<Bid>>(
    query ? `/bids?${query}` : '/bids',
  );

  useEffect(() => {
    setBids(data?.data ?? []);
    if (data) {
      setServerTotal(data.total);
    }
  }, [data]);

  useEffect(() => {
    if (error) {
      showToast({
        title: 'Unable to fetch bids',
        description: error,
        variant: 'error',
      });
    }
  }, [error, showToast]);

  const visibleBids = useMemo(() => {
    return [...bids].sort((a, b) => {
      const left = new Date(a.createdAt).getTime();
      const right = new Date(b.createdAt).getTime();
      return sortOrder === 'desc' ? right - left : left - right;
    });
  }, [bids, sortOrder]);

  const totalPages = getTotalPages(serverTotal, pageSize);
  const pageTitle =
    userRole === 'customer' ? 'My Bids' : canManageBids ? 'Bid Management' : 'Bid Directory';
  const pageDescription =
    userRole === 'customer'
      ? 'Review the bids placed for your purchased and active auction records.'
      : userRole === 'broker'
        ? 'Track and update the bids assigned to you across your dealership inventory.'
        : 'Monitor bid amounts and bidder activity within your scoped inventory.';
  const columns = canManageBids
    ? [
        '',
        'Bid amount',
        'Broker',
        'Customer',
        'Vehicle ID',
        'Time',
        'Status',
        'Update status',
        'View',
      ]
    : ['', 'Bid amount', 'Broker', 'Customer', 'Vehicle ID', 'Time', 'Status', 'View'];

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = visibleBids.length > 0 && visibleBids.every((b) => selectedIds.has(b.id));

  const onExport = () => {
    const exportData =
      selectedIds.size > 0 ? visibleBids.filter((b) => selectedIds.has(b.id)) : visibleBids;
    exportToCsv('bids', exportData, [
      { key: 'id', label: 'Bid ID' },
      { key: 'amount', label: 'Amount' },
      { key: 'status', label: 'Status' },
      { key: 'vehicleId', label: 'Vehicle ID' },
      { key: 'brokerId', label: 'Broker ID' },
      { key: 'customerId', label: 'Customer ID' },
      { key: 'createdAt', label: 'Created' },
    ]);
    showToast({
      title: 'Export complete',
      description: `${exportData.length} bids exported.`,
      variant: 'success',
    });
  };

  const onCreateBid = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    try {
      const created = await post<Bid, CreateBidPayload>('/bids', {
        ...formState,
        amount: Number(formState.amount),
      });

      setBids((prev) => [created, ...prev.filter((bid) => bid.id !== created.id)]);
      setServerTotal((prev) => prev + 1);
      setFormState({
        amount: 0,
        vehicleId: '',
        brokerId: '',
        customerId: '',
        status: 'pending',
      });

      showToast({
        title: 'Bid created',
        description: 'Your bid was submitted successfully.',
        variant: 'success',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create bid.';

      showToast({
        title: 'Create bid failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const onStatusChange = async (bidId: string, status: BidStatus) => {
    setUpdatingId(bidId);

    // Optimistic update: apply immediately, rollback on failure
    const previousBids = bids;
    setBids((prev) => prev.map((bid) => (bid.id === bidId ? { ...bid, status } : bid)));

    try {
      const updated = await patch<Bid, { status: BidStatus }>(`/bids/${bidId}/status`, { status });
      setBids((prev) =>
        prev.map((bid) => (bid.id === bidId ? { ...bid, status: updated.status } : bid)),
      );
      showToast({ title: 'Bid status updated', variant: 'success' });
    } catch (statusError) {
      // Rollback to previous state
      setBids(previousBids);
      const message =
        statusError instanceof Error ? statusError.message : 'Failed to update bid status.';
      showToast({ title: 'Status update failed', description: message, variant: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        {canManageBids ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <h2 className="text-base font-semibold">Create bid</h2>
            <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" onSubmit={onCreateBid}>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Amount"
                value={formState.amount || ''}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, amount: Number(event.target.value) }))
                }
                required
              />
              <Input
                placeholder="Vehicle ID"
                value={formState.vehicleId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, vehicleId: event.target.value }))
                }
                required
              />
              <Input
                placeholder="Broker ID"
                value={formState.brokerId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, brokerId: event.target.value }))
                }
                required
              />
              <Input
                placeholder="Customer ID"
                value={formState.customerId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, customerId: event.target.value }))
                }
                required
              />
              <FilterSelect
                label="Status"
                value={formState.status}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, status: event.target.value as BidStatus }))
                }
              >
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </FilterSelect>
              <div className="md:col-span-2 xl:col-span-3">
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {submitting ? 'Creating bid...' : 'Create bid'}
                </Button>
              </div>
            </form>
          </Card>
        ) : null}

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {showDealerFilters ? (
              <Input
                placeholder="Filter by dealer ID"
                value={dealerId}
                onChange={(event) => {
                  setDealerId(event.target.value);
                  setCurrentPage(1);
                }}
              />
            ) : null}
            {showBrokerFilter ? (
              <Input
                placeholder="Filter by broker ID"
                value={brokerIdFilter}
                onChange={(event) => {
                  setBrokerIdFilter(event.target.value);
                  setCurrentPage(1);
                }}
              />
            ) : null}
            <Input
              placeholder="Search bid, vehicle, broker, or customer ID"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
            />
            <FilterSelect
              label="Filter by status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as 'all' | BidStatus);
                setCurrentPage(1);
              }}
            >
              <option value="all">All statuses</option>
              {statusOptions.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Sort by time"
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as 'desc' | 'asc')}
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </FilterSelect>
          </div>

          <BulkActionsBar
            selectedCount={selectedIds.size}
            totalCount={visibleBids.length}
            allSelected={allSelected}
            onSelectAll={() => setSelectedIds(new Set(visibleBids.map((b) => b.id)))}
            onDeselectAll={() => setSelectedIds(new Set())}
            onExport={onExport}
          />

          {loading ? <PageSkeleton cards={1} rows={6} /> : null}
          {error && !loading ? <ApiFallback title="Unable to load bids" message={error} /> : null}

          {!loading && !error ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-sm">
                <caption className="sr-only">Bids tracking table</caption>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th
                        key={column}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleBids.map((bid) => (
                    <tr
                      key={bid.id}
                      className={`transition-colors hover:bg-background/70 ${selectedIds.has(bid.id) ? 'bg-gold/5' : ''}`}
                    >
                      <td className="border-b border-border px-3 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(bid.id)}
                          onChange={() => toggleSelect(bid.id)}
                          className="h-4 w-4 rounded border-border"
                        />
                      </td>
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {currencyFormatter.format(Number(bid.amount))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.brokerId}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.customerId}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.vehicleId}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(bid.createdAt).toLocaleString('en-US')}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
                      </td>
                      {canManageBids ? (
                        <td className="border-b border-border px-3 py-3">
                          <FilterSelect
                            label={`Update status for bid ${bid.id}`}
                            value={bid.status}
                            onChange={(event) =>
                              onStatusChange(bid.id, event.target.value as BidStatus)
                            }
                            disabled={updatingId === bid.id}
                          >
                            {statusOptions.map((status) => (
                              <option key={status} value={status}>
                                {status}
                              </option>
                            ))}
                          </FilterSelect>
                        </td>
                      ) : null}
                      <td className="border-b border-border px-3 py-3">
                        <Link href={`/bids/${bid.id}`}>
                          <Button variant="ghost" className="h-8 w-8 p-0">
                            <Eye size={15} />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {!loading && !error && visibleBids.length === 0 ? (
            <p className="text-sm text-textSecondary">No bids found for the selected filters.</p>
          ) : null}

          <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {(currentPage - 1) * pageSize + (visibleBids.length ? 1 : 0)}-
              {(currentPage - 1) * pageSize + visibleBids.length} of {serverTotal}
            </p>
            <div className="flex items-center gap-2">
              <FilterSelect
                label="Rows per page"
                value={String(pageSize)}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setCurrentPage(1);
                }}
                className="w-28"
              >
                {[5, 10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </FilterSelect>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft size={16} />
              </Button>
              <span className="text-sm text-textSecondary">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={currentPage === totalPages}
              >
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
