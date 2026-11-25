'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, DollarSign, Loader2, Receipt } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { useDebounce } from '@/hooks/useDebounce';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FilterSelect } from '@/components/shared/filter-select';
import { post } from '@/lib/api';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/toast-provider';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { ApiFallback } from '@/components/shared/api-fallback';
import { getTotalPages } from '@/lib/pagination';
import type {
  CreatePurchasePayload,
  PaginatedResponse,
  Purchase,
  PurchaseListResponse,
} from '@/shared/types';

const DEFAULT_PAGE_SIZE = 10;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

type InvoiceRow = {
  id: string;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  createdAt: string;
  customer: { id: string; user: { name: string } } | null;
  vehicle: { id: string; lotNumber: string } | null;
};

type PaymentRow = {
  id: string;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
  customer: { id: string; user: { name: string } } | null;
  invoice: { id: string; total: number | string; status: string };
};

export default function PurchasesPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdminView = userRole === 'admin';
  const isDealerView = userRole === 'dealer';
  const canCreatePurchase = userRole === 'admin' || userRole === 'dealer';
  const [dealerFilter, setDealerFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [submitting, setSubmitting] = useState(false);
  const [createdPurchase, setCreatedPurchase] = useState<Purchase | null>(null);
  const [serverTotal, setServerTotal] = useState(0);

  const [formState, setFormState] = useState<CreatePurchasePayload>({
    vehicleId: '',
    customerId: '',
    dealerId: '',
    finalPrice: 0,
    fees: 0,
  });

  const queryParams = new URLSearchParams({ includeSummary: 'true' });
  if (dealerFilter.trim()) queryParams.set('dealerId', dealerFilter.trim());
  if (customerFilter.trim()) queryParams.set('customerId', customerFilter.trim());
  const debouncedSearch = useDebounce(searchQuery);
  if (debouncedSearch.trim()) queryParams.set('search', debouncedSearch.trim());
  queryParams.set('limit', String(pageSize));
  queryParams.set('offset', String((currentPage - 1) * pageSize));

  const { data, loading, error } = useGet<PurchaseListResponse>(
    `/purchases?${queryParams.toString()}`,
  );
  const { data: invoicesData } = useGet<PaginatedResponse<InvoiceRow>>(
    `/invoices?limit=20&offset=0${dealerFilter ? `&dealerId=${dealerFilter}` : ''}${customerFilter ? `&customerId=${customerFilter}` : ''}`,
  );
  const { data: paymentsData } = useGet<PaginatedResponse<PaymentRow>>(
    `/payments?limit=20&offset=0${dealerFilter ? `&dealerId=${dealerFilter}` : ''}${customerFilter ? `&customerId=${customerFilter}` : ''}`,
  );

  useEffect(() => {
    if (data) {
      setServerTotal(data.total);
    }
  }, [data]);

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to fetch purchases', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  const purchases = useMemo(() => {
    const base = data?.data ?? [];
    return createdPurchase
      ? [createdPurchase, ...base.filter((purchase) => purchase.id !== createdPurchase.id)]
      : base;
  }, [createdPurchase, data]);

  const totalPurchases = data?.summary?.totalPurchases ?? purchases.length;
  const totalRevenue =
    data?.summary?.totalRevenue ??
    purchases.reduce(
      (sum, purchase) =>
        sum + Number(purchase.totalCost ?? Number(purchase.finalPrice) + Number(purchase.fees)),
      0,
    );
  const totalPages = getTotalPages(serverTotal, pageSize);
  const invoices = invoicesData?.data ?? [];
  const payments = paymentsData?.data ?? [];
  const outstandingInvoices = invoices.filter(
    (invoice) => !['paid', 'cancelled'].includes(invoice.status),
  );
  const outstandingBalance = outstandingInvoices.reduce(
    (sum, invoice) => sum + Number(invoice.total),
    0,
  );
  const recordedPayments = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const pageTitle = isDealerView ? 'Dealership Purchases' : 'Purchases';
  const pageDescription = isDealerView
    ? 'Track finalized deals, fees, invoice exposure, and posted payments for your dealership inventory.'
    : 'Track finalized deals with transparent pricing, fees, and total cost.';
  const purchaseCountLabel = isDealerView ? 'Dealership Purchases' : 'Total Purchases';
  const revenueLabel = isDealerView ? 'Dealership Revenue' : 'Total Revenue';
  const openBalanceLabel = isDealerView ? 'Open Invoice Balance' : 'Outstanding Invoices';
  const paymentsLabel = isDealerView ? 'Payments Posted' : 'Payments Recorded';

  const onCreatePurchase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    try {
      const created = await post<Purchase, CreatePurchasePayload>('/purchases', {
        ...formState,
        finalPrice: Number(formState.finalPrice),
        fees: Number(formState.fees),
      });

      setCreatedPurchase(created);
      setServerTotal((prev) => prev + 1);
      setFormState({ vehicleId: '', customerId: '', dealerId: '', finalPrice: 0, fees: 0 });
      showToast({
        title: 'Purchase created',
        description: 'The ledger has been updated.',
        variant: 'success',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create purchase.';
      showToast({ title: 'Create purchase failed', description: message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        {canCreatePurchase ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <h2 className="text-base font-semibold">Create purchase</h2>
            <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" onSubmit={onCreatePurchase}>
              <Input
                placeholder="Vehicle ID"
                value={formState.vehicleId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, vehicleId: event.target.value }))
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
              <Input
                placeholder="Dealer ID"
                value={formState.dealerId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, dealerId: event.target.value }))
                }
                required
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Final price"
                value={formState.finalPrice || ''}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, finalPrice: Number(event.target.value) }))
                }
                required
              />
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="Fees"
                value={formState.fees || ''}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, fees: Number(event.target.value) }))
                }
                required
              />
              <div className="md:col-span-2 xl:col-span-3">
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {submitting ? 'Creating purchase...' : 'Create purchase'}
                </Button>
              </div>
            </form>
          </Card>
        ) : null}

        <Card className="space-y-4 p-4 sm:p-6">
          <div className="grid gap-3 md:grid-cols-2">
            {isAdminView ? (
              <Input
                placeholder="Filter by dealer ID"
                value={dealerFilter}
                onChange={(event) => {
                  setDealerFilter(event.target.value);
                  setCurrentPage(1);
                }}
              />
            ) : null}
            <Input
              placeholder="Filter by customer ID"
              value={customerFilter}
              onChange={(event) => {
                setCustomerFilter(event.target.value);
                setCurrentPage(1);
              }}
            />
            <Input
              placeholder={
                isAdminView
                  ? 'Search by purchase, vehicle, customer, or dealer ID'
                  : 'Search by purchase, vehicle, or customer ID'
              }
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setCurrentPage(1);
              }}
              className="md:col-span-2"
            />
          </div>
          <p className="text-xs text-textSecondary">
            Purchase entries are immutable ledger records. Update and delete operations are
            intentionally blocked by the API.
          </p>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card className="p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm text-textSecondary">{purchaseCountLabel}</p>
              <Receipt size={16} className="text-textSecondary" />
            </div>
            <p className="text-3xl font-semibold text-textPrimary">{totalPurchases}</p>
          </Card>
          <Card className="border-gold/40 bg-gold/5 p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm text-textSecondary">{revenueLabel}</p>
              <DollarSign size={16} className="text-gold" />
            </div>
            <p className="text-3xl font-semibold text-gold">{usd.format(totalRevenue)}</p>
          </Card>
          <Card className="p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm text-textSecondary">{openBalanceLabel}</p>
              <Receipt size={16} className="text-textSecondary" />
            </div>
            <p className="text-3xl font-semibold text-textPrimary">
              {usd.format(outstandingBalance)}
            </p>
          </Card>
          <Card className="p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm text-textSecondary">{paymentsLabel}</p>
              <DollarSign size={16} className="text-textSecondary" />
            </div>
            <p className="text-3xl font-semibold text-textPrimary">
              {usd.format(recordedPayments)}
            </p>
          </Card>
        </div>

        <Card className="p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold">Purchase Ledger</h2>
            <p className="text-sm text-textSecondary">All values shown in USD</p>
          </div>

          {loading ? <PageSkeleton cards={1} rows={6} /> : null}
          {error && !loading ? (
            <ApiFallback title="Unable to load purchases" message={error} />
          ) : null}

          {!loading && !error ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left text-sm">
                <caption className="sr-only">Purchases ledger table</caption>
                <thead>
                  <tr>
                    {[
                      'Vehicle ID',
                      'Final price',
                      'Fees',
                      'Total cost',
                      'Customer ID',
                      'Created',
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
                  {purchases.map((purchase) => (
                    <tr key={purchase.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {purchase.vehicleId}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textPrimary">
                        {usd.format(Number(purchase.finalPrice))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {usd.format(Number(purchase.fees))}
                      </td>
                      <td className="border-b border-border px-3 py-3 font-semibold text-gold">
                        {usd.format(Number(purchase.totalCost))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {purchase.customerId}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(purchase.createdAt).toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {!loading && !error && purchases.length === 0 ? (
            <p className="text-sm text-textSecondary">No purchases found.</p>
          ) : null}

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {(currentPage - 1) * pageSize + (purchases.length ? 1 : 0)}-
              {(currentPage - 1) * pageSize + purchases.length} of {serverTotal}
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

        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Invoices</h2>
              <p className="text-sm text-textSecondary">Latest 20 records</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Status', 'Lot', 'Customer', 'Subtotal', 'Fees', 'Total', 'Due'].map(
                      (column) => (
                        <th
                          key={column}
                          className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                        >
                          {column}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-center text-textSecondary" colSpan={7}>
                        No invoices found for the current filters.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((invoice) => (
                      <tr key={invoice.id} className="transition-colors hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 capitalize text-textPrimary">
                          {invoice.status.replace(/_/g, ' ')}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">
                          {invoice.vehicle?.lotNumber ?? 'Unassigned'}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {invoice.customer?.user.name ?? 'No customer'}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {invoice.subtotal === null
                            ? 'Restricted'
                            : usd.format(Number(invoice.subtotal))}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {invoice.fees === null
                            ? 'Restricted'
                            : usd.format(Number(invoice.fees ?? 0))}
                        </td>
                        <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                          {usd.format(Number(invoice.total))}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {invoice.dueAt
                            ? new Date(invoice.dueAt).toLocaleDateString('en-US')
                            : 'Open'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Payments</h2>
              <p className="text-sm text-textSecondary">Latest 20 records</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {[
                      'Status',
                      'Customer',
                      'Amount',
                      'Method',
                      'Reference',
                      'Invoice',
                      'Received',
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
                      <td className="px-3 py-6 text-center text-textSecondary" colSpan={7}>
                        No payments found for the current filters.
                      </td>
                    </tr>
                  ) : (
                    payments.map((payment) => (
                      <tr key={payment.id} className="transition-colors hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 capitalize text-textPrimary">
                          {payment.status.replace(/_/g, ' ')}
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
                          {payment.reference ?? 'No ref'}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {payment.invoice.status.replace(/_/g, ' ')} ·{' '}
                          {usd.format(Number(payment.invoice.total))}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString(
                            'en-US',
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}
