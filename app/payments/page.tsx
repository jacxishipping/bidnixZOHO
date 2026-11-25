'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CreditCard } from 'lucide-react';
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
import type { PaginatedResponse, PaymentRecord, PaymentStatus } from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const paymentStatusOptions: PaymentStatus[] = ['pending', 'posted', 'failed', 'reversed'];

const paymentToneMap: Record<PaymentStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  pending: 'warning',
  posted: 'success',
  failed: 'danger',
  reversed: 'muted',
};

const formatStatusLabel = (status: string) => status.replace(/_/g, ' ');

export default function PaymentsPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdminView = userRole === 'admin';
  const pageDescription =
    userRole === 'broker'
      ? 'Review payment activity exposed through your assigned auction account grants and drill into individual receipts.'
      : userRole === 'dealer'
        ? 'Track dealership payment posting, invoice linkage, and customer settlement visibility.'
        : 'Log and reconcile visible customer payments against invoices.';
  const [dealerIdFilter, setDealerIdFilter] = useState('');
  const [customerIdFilter, setCustomerIdFilter] = useState('');
  const [invoiceIdFilter, setInvoiceIdFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'all'>('all');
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
  if (invoiceIdFilter.trim()) {
    params.set('invoiceId', invoiceIdFilter.trim());
  }
  if (statusFilter !== 'all') {
    params.set('status', statusFilter);
  }

  const { data, loading, error } = useGet<PaginatedResponse<PaymentRecord>>(
    `/payments?${params.toString()}`,
  );

  useEffect(() => {
    if (data) {
      setServerTotal(data.total);
    }
  }, [data]);

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to fetch payments', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  const payments = data?.data ?? [];
  const totalPages = getTotalPages(serverTotal, pageSize);
  const visibleAmount = useMemo(
    () => payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
    [payments],
  );
  const postedAmount = useMemo(
    () =>
      payments
        .filter((payment) => payment.status === 'posted')
        .reduce((sum, payment) => sum + Number(payment.amount), 0),
    [payments],
  );
  const pendingCount = useMemo(
    () => payments.filter((payment) => payment.status === 'pending').length,
    [payments],
  );
  const reversedCount = useMemo(
    () => payments.filter((payment) => payment.status === 'reversed').length,
    [payments],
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
        <ApiFallback title="Unable to load payments" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title="Payments" description={pageDescription} />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Visible Payments</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">{serverTotal}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Visible Amount</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {usd.format(visibleAmount)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Posted Amount</p>
            <p className="mt-2 text-3xl font-semibold text-gold">{usd.format(postedAmount)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Pending / Reversed</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {pendingCount} / {reversedCount}
            </p>
          </Card>
        </div>

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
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
            <Input
              placeholder="Filter by invoice ID"
              value={invoiceIdFilter}
              onChange={(event) => {
                setInvoiceIdFilter(event.target.value);
                setCurrentPage(1);
              }}
            />
            <FilterSelect
              label="Payment status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as PaymentStatus | 'all');
                setCurrentPage(1);
              }}
            >
              <option value="all">All statuses</option>
              {paymentStatusOptions.map((status) => (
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
              <h2 className="text-base font-semibold">Payment Ledger</h2>
              <p className="text-sm text-textSecondary">Visible settlement records only.</p>
            </div>
            <CreditCard size={16} className="text-textSecondary" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Payments table</caption>
              <thead>
                <tr>
                  {[
                    'Payment',
                    'Status',
                    'Customer',
                    'Amount',
                    'Method',
                    'Invoice',
                    'Received',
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
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-textSecondary">
                      No payments found for the current filters.
                    </td>
                  </tr>
                ) : (
                  payments.map((payment) => (
                    <tr key={payment.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3">
                        <div className="space-y-1">
                          <p className="font-medium text-textPrimary">
                            {payment.reference ?? `Payment ${payment.id.slice(0, 8)}`}
                          </p>
                          <p className="text-xs text-textSecondary">
                            Created {new Date(payment.createdAt).toLocaleDateString('en-US')}
                          </p>
                        </div>
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge
                          label={formatStatusLabel(payment.status)}
                          tone={paymentToneMap[payment.status]}
                        />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {payment.customer?.user.name ?? 'No customer'}
                      </td>
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {usd.format(Number(payment.amount))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {payment.method ?? 'Manual'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {payment.invoice.id.slice(0, 8)} ·{' '}
                        {formatStatusLabel(payment.invoice.status)}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString(
                          'en-US',
                        )}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-right">
                        <Link
                          href={`/payments/${payment.id}`}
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
              Showing {offset + (payments.length ? 1 : 0)}-{offset + payments.length} of{' '}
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
