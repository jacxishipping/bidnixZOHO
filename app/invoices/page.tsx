'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { getTotalPages } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type { InvoiceRecord, InvoiceStatus, PaginatedResponse } from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const invoiceStatusOptions: InvoiceStatus[] = [
  'draft',
  'issued',
  'partially_paid',
  'paid',
  'overdue',
  'cancelled',
];

const invoiceToneMap: Record<
  InvoiceStatus,
  'success' | 'danger' | 'warning' | 'muted' | 'highlight'
> = {
  draft: 'muted',
  issued: 'warning',
  partially_paid: 'highlight',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'muted',
};

const formatStatusLabel = (status: string) => status.replace(/_/g, ' ');

export default function InvoicesPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdminView = userRole === 'admin';
  const isDealerView = userRole === 'dealer';
  const pageDescription =
    userRole === 'broker'
      ? 'Review invoices exposed through your assigned auction account grants and drill into individual billing records.'
      : userRole === 'dealer'
        ? 'Track dealership invoice totals, due dates, and payment state across your visible purchases.'
        : 'Track drafts, due invoices, and billing totals across the visible purchase ledger.';
  const [dealerIdFilter, setDealerIdFilter] = useState('');
  const [customerIdFilter, setCustomerIdFilter] = useState('');
  const [brokerIdFilter, setBrokerIdFilter] = useState('');
  const [auctionAccountIdFilter, setAuctionAccountIdFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | 'all'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [serverTotal, setServerTotal] = useState(0);

  const offset = (currentPage - 1) * pageSize;
  const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });

  if (isAdminView && dealerIdFilter.trim()) {
    params.set('dealerId', dealerIdFilter.trim());
  }
  if (customerIdFilter.trim()) {
    params.set('customerId', customerIdFilter.trim());
  }
  if ((isAdminView || isDealerView) && brokerIdFilter.trim()) {
    params.set('brokerId', brokerIdFilter.trim());
  }
  if (auctionAccountIdFilter.trim()) {
    params.set('auctionAccountId', auctionAccountIdFilter.trim());
  }
  if (statusFilter !== 'all') {
    params.set('status', statusFilter);
  }

  const { data, loading, error } = useGet<PaginatedResponse<InvoiceRecord>>(
    `/invoices?${params.toString()}`,
  );

  useEffect(() => {
    if (data) {
      setServerTotal(data.total);
    }
  }, [data]);

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to fetch invoices', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  const invoices = data?.data ?? [];
  const totalPages = getTotalPages(serverTotal, pageSize);

  const visibleTotal = useMemo(
    () => invoices.reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [invoices],
  );
  const openBalance = useMemo(
    () =>
      invoices
        .filter((invoice) => !['paid', 'cancelled'].includes(invoice.status))
        .reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [invoices],
  );
  const overdueCount = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'overdue').length,
    [invoices],
  );
  const paidCount = useMemo(
    () => invoices.filter((invoice) => invoice.status === 'paid').length,
    [invoices],
  );

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  }

  if (error && !data) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load invoices" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="Invoices" description={pageDescription} />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Visible Invoices</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">{serverTotal}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Visible Invoice Total</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {usd.format(visibleTotal)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Open Balance</p>
            <p className="mt-2 text-3xl font-semibold text-gold">{usd.format(openBalance)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Paid / Overdue</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {paidCount} / {overdueCount}
            </p>
          </Card>
        </div>

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {isAdminView ? (
              <Input
                placeholder="Filter by dealer ID"
                value={dealerIdFilter}
                onChange={(event) => {
                  setDealerIdFilter(event.target.value);
                  setCurrentPage(1);
                }}
              />
            ) : null}
            <Input
              placeholder="Filter by customer ID"
              value={customerIdFilter}
              onChange={(event) => {
                setCustomerIdFilter(event.target.value);
                setCurrentPage(1);
              }}
            />
            {isAdminView || isDealerView ? (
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
              placeholder="Filter by auction account ID"
              value={auctionAccountIdFilter}
              onChange={(event) => {
                setAuctionAccountIdFilter(event.target.value);
                setCurrentPage(1);
              }}
            />
            <FilterSelect
              label="Invoice status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as InvoiceStatus | 'all');
                setCurrentPage(1);
              }}
            >
              <option value="all">All statuses</option>
              {invoiceStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {formatStatusLabel(status)}
                </option>
              ))}
            </FilterSelect>
          </div>
        </Card>

        <Card className="p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold">Invoice Ledger</h2>
              <p className="text-sm text-textSecondary">Visible billing records only.</p>
            </div>
            <FileText size={16} className="text-textSecondary" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Invoices table</caption>
              <thead>
                <tr>
                  {[
                    'Invoice',
                    'Status',
                    'Customer',
                    'Vehicle',
                    'Account',
                    'Total',
                    'Due',
                    'Details',
                  ].map((column) => (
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
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-textSecondary">
                      No invoices found for the current filters.
                    </td>
                  </tr>
                ) : (
                  invoices.map((invoice) => (
                    <tr key={invoice.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3">
                        <div className="space-y-1">
                          <p className="font-medium text-textPrimary">
                            {invoice.externalInvoiceNo ?? `Draft ${invoice.id.slice(0, 8)}`}
                          </p>
                          <p className="text-xs text-textSecondary">
                            Created {new Date(invoice.createdAt).toLocaleDateString('en-US')}
                          </p>
                        </div>
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge
                          label={formatStatusLabel(invoice.status)}
                          tone={invoiceToneMap[invoice.status]}
                        />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {invoice.customer?.user.name ?? 'No customer'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {invoice.vehicle?.lotNumber ?? 'No lot linked'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {invoice.auctionAccount?.platform
                          ? `${invoice.auctionAccount.platform.toUpperCase()} · ${invoice.auctionAccount.id.slice(0, 8)}`
                          : 'No account linked'}
                      </td>
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {usd.format(Number(invoice.total))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {invoice.dueAt
                          ? new Date(invoice.dueAt).toLocaleDateString('en-US')
                          : 'Open'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-right">
                        <Link
                          href={`/invoices/${invoice.id}`}
                          className="text-sm font-medium text-gold hover:text-gold/80"
                        >
                          View details
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {offset + (invoices.length ? 1 : 0)}-{offset + invoices.length} of{' '}
              {serverTotal}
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
