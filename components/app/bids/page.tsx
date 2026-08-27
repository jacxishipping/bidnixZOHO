'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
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
import { useGet } from '@/hooks/useApi';
import { useToast } from '@/components/ui/toast-provider';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import type { Bid, BidStatus, PaginatedResponse } from '@/shared/types';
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

type BidListItem = Bid & {
  source: 'desk' | 'mobile' | 'web' | 'automation' | 'sync' | 'live_lane';
  dealer: { id: string; name: string } | null;
  vehicle: {
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
  };
  broker: { id: string; name: string } | null;
  customer: { id: string; name: string } | null;
  submittedBy: { id: string; name: string; email: string } | null;
  approvedAmount: number | string | null;
};

const getVehicleLabel = (vehicle: BidListItem['vehicle']) =>
  [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
  `Lot ${vehicle.lotNumber}`;

const bidSourceLabels: Record<BidListItem['source'], string> = {
  desk: 'Placed through JX Bidding',
  mobile: 'Placed through JX Bidding',
  web: 'Placed through JX Bidding',
  automation: 'Placed through JX Bidding',
  live_lane: 'Placed through JX Bidding',
  sync: 'Imported from Copart - needs review',
};

export default function BidsPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const searchParams = useSearchParams();
  const globalSearchQuery = searchParams.get('search') ?? '';
  const requestedStatus = searchParams.get('status');
  const [searchQuery, setSearchQuery] = useState(globalSearchQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | BidStatus>(
    requestedStatus && statusOptions.includes(requestedStatus as BidStatus)
      ? (requestedStatus as BidStatus)
      : 'all',
  );
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [bids, setBids] = useState<BidListItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [serverTotal, setServerTotal] = useState(0);
  const [reviewVersion, setReviewVersion] = useState(0);
  const [reviewingBidId, setReviewingBidId] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchQuery);

  const queryParams = new URLSearchParams();
  if (debouncedSearch.trim()) queryParams.set('search', debouncedSearch.trim());
  if (statusFilter !== 'all') queryParams.set('status', statusFilter);
  queryParams.set('limit', String(pageSize));
  queryParams.set('offset', String((currentPage - 1) * pageSize));
  queryParams.set('_review', String(reviewVersion));

  const query = queryParams.toString();
  const { data, loading, error } = useGet<PaginatedResponse<BidListItem>>(
    query ? `/bids?${query}` : '/bids',
  );

  useEffect(() => {
    setSearchQuery(globalSearchQuery);
    setCurrentPage(1);
  }, [globalSearchQuery]);

  useEffect(() => {
    setStatusFilter(
      requestedStatus && statusOptions.includes(requestedStatus as BidStatus)
        ? (requestedStatus as BidStatus)
        : 'all',
    );
    setCurrentPage(1);
  }, [requestedStatus]);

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
  const pageTitle = userRole === 'customer' || userRole === 'broker' ? 'My Bids' : 'Bid Directory';
  const pageDescription =
    userRole === 'customer'
      ? 'Review the bids placed for your purchased and active auction records.'
      : userRole === 'broker'
        ? 'Track bids placed through your shared Copart account. Only your bids and lots are shown.'
        : 'Monitor bid amounts and bidder activity within your scoped inventory.';
  const canReviewCustomerRequests = userRole === 'admin' || userRole === 'broker';
  const columns = [
    '',
    'Bid amount',
    'Dealer',
    'Broker',
    'Customer',
    'Submitted by',
    'Vehicle',
    'Source',
    'Time',
    'Status',
    'Review',
    'View',
  ];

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
    exportToCsv(
      'bids',
      exportData.map((bid) => ({
        bidId: bid.id,
        amount: bid.amount,
        status: bid.status,
        lotNumber: bid.vehicle.lotNumber,
        vehicle: getVehicleLabel(bid.vehicle),
        dealer: bid.dealer?.name ?? 'Not assigned',
        broker: bid.broker?.name ?? 'Not assigned',
        customer: bid.customer?.name ?? 'Not assigned',
        submittedBy: bid.submittedBy?.name ?? 'System / Unknown',
        source: bidSourceLabels[bid.source],
        createdAt: bid.createdAt,
      })),
      [
        { key: 'bidId', label: 'Bid ID' },
        { key: 'amount', label: 'Amount' },
        { key: 'status', label: 'Status' },
        { key: 'lotNumber', label: 'Lot number' },
        { key: 'vehicle', label: 'Vehicle' },
        { key: 'dealer', label: 'Dealer' },
        { key: 'broker', label: 'Broker' },
        { key: 'customer', label: 'Customer' },
        { key: 'submittedBy', label: 'Submitted by' },
        { key: 'source', label: 'Source' },
        { key: 'createdAt', label: 'Created' },
      ],
    );
    showToast({
      title: 'Export complete',
      description: `${exportData.length} bids exported.`,
      variant: 'success',
    });
  };

  const reviewCustomerRequest = async (bid: BidListItem, approved: boolean) => {
    setReviewingBidId(bid.id);
    try {
      await post(`/bids/${bid.id}/approval`, { approved });
      setReviewVersion((current) => current + 1);
      showToast({
        title: approved ? 'Bid approved' : 'Bid rejected',
        description: approved
          ? `Lot ${bid.vehicle.lotNumber} is now ready for approved bid handling.`
          : `Lot ${bid.vehicle.lotNumber} request was declined.`,
        variant: approved ? 'success' : 'info',
      });
    } catch (reviewError) {
      const message = reviewError instanceof Error ? reviewError.message : 'Unable to review bid.';
      showToast({ title: 'Review failed', description: message, variant: 'error' });
    } finally {
      setReviewingBidId(null);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Input
              placeholder="Search lot, vehicle, broker, or customer"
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
              <table className="w-full min-w-[1100px] border-separate border-spacing-0 text-left text-sm">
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
                        {bid.dealer?.name ?? 'Not assigned'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.broker?.name ?? 'Not assigned'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.customer?.name ?? 'Not assigned'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        <p className="font-medium text-textPrimary">
                          {bid.submittedBy?.name ?? 'System / Unknown'}
                        </p>
                        <p className="mt-0.5 text-xs">
                          {bid.submittedBy?.email ?? 'No user attached'}
                        </p>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        <p className="font-medium text-textPrimary">
                          {getVehicleLabel(bid.vehicle)}
                        </p>
                        <p className="mt-0.5 text-xs">Lot {bid.vehicle.lotNumber}</p>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bidSourceLabels[bid.source]}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(bid.createdAt).toLocaleString('en-US')}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        {canReviewCustomerRequests &&
                        bid.status === 'pending' &&
                        bid.approvedAmount == null ? (
                          <div className="flex items-center gap-2">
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
                        ) : bid.status === 'pending' && bid.approvedAmount == null ? (
                          <span className="text-xs text-textSecondary">Broker review pending</span>
                        ) : (
                          <span className="text-xs text-textSecondary">—</span>
                        )}
                      </td>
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
