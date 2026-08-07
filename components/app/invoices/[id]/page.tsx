'use client';

import Link from 'next/link';
import { use, useEffect } from 'react';
import { notFound } from 'next/navigation';
import { FileText, Receipt, Wallet } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import type { InvoiceRecord, PaginatedResponse, PaymentRecord } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const invoiceToneMap = {
  draft: 'muted',
  issued: 'warning',
  partially_paid: 'highlight',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'muted',
} as const;

const paymentToneMap = {
  pending: 'warning',
  posted: 'success',
  failed: 'danger',
  reversed: 'muted',
} as const;

const formatStatusLabel = (status: string) => status.replace(/_/g, ' ');

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const { data: invoice, loading, error, errorInfo } = useGet<InvoiceRecord>(`/invoices/${id}`);
  const { data: paymentsData } = useGet<PaginatedResponse<PaymentRecord>>(
    `/payments?invoiceId=${id}&limit=20&offset=0`,
  );

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to load invoice', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  if (!loading && errorInfo?.status === 404) notFound();
  if (loading && !invoice) {
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  }
  if (error && !invoice) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load invoice" message={error} />
      </AppShell>
    );
  }
  if (!invoice) {
    return null;
  }

  const relatedPayments = paymentsData?.data ?? [];
  const amountPaid = relatedPayments
    .filter((payment) => payment.status === 'posted')
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  const balanceDue = Math.max(Number(invoice.total) - amountPaid, 0);
  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Invoices', href: '/invoices' },
    { label: invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}` },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}`}
          description={`Billing record for ${invoice.vehicle?.lotNumber ?? 'an unlinked lot'} and ${invoice.customer?.user.name ?? 'an unassigned customer'}.`}
          breadcrumbs={breadcrumbs}
          actions={
            <StatusBadge
              label={formatStatusLabel(invoice.status)}
              tone={invoiceToneMap[invoice.status]}
            />
          }
        />

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Invoice Total</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {usd.format(Number(invoice.total))}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Amount Paid</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">{usd.format(amountPaid)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Balance Due</p>
            <p className="mt-2 text-3xl font-semibold text-gold">{usd.format(balanceDue)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Related Payments</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">{relatedPayments.length}</p>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <FileText size={16} className="text-textSecondary" />
              <h2 className="text-base font-semibold">Invoice Details</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Subtotal</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.subtotal == null ? 'Restricted' : usd.format(Number(invoice.subtotal))}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Fees</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.fees == null ? 'Restricted' : usd.format(Number(invoice.fees))}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Due Date</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-US') : 'Open'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Issued At</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.issuedAt
                    ? new Date(invoice.issuedAt).toLocaleDateString('en-US')
                    : 'Not issued'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Paid At</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-US') : 'Unpaid'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Auction Account</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.auctionAccount
                    ? `${invoice.auctionAccount.platform.toUpperCase()} · ${invoice.auctionAccount.id.slice(0, 8)}`
                    : 'No account linked'}
                </p>
              </div>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Receipt size={16} className="text-textSecondary" />
              <h2 className="text-base font-semibold">Assignment</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Customer</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.customer?.user.name ?? 'No customer'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer Code</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.customer?.customerCode ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Broker</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.broker?.user.name ?? 'No broker'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Vehicle</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.vehicle?.lotNumber ?? 'No lot linked'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Purchase ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                  {invoice.purchase?.id ?? 'No purchase linked'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Created</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {new Date(invoice.createdAt).toLocaleString('en-US')}
                </p>
              </div>
            </div>
          </Card>
        </div>

        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Wallet size={16} className="text-textSecondary" />
            <h2 className="text-base font-semibold">Related Payments</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  {['Status', 'Amount', 'Method', 'Reference', 'Received', 'Details'].map(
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
                {relatedPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-textSecondary">
                      No payments recorded for this invoice yet.
                    </td>
                  </tr>
                ) : (
                  relatedPayments.map((payment) => (
                    <tr key={payment.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge
                          label={formatStatusLabel(payment.status)}
                          tone={paymentToneMap[payment.status]}
                        />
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
                        {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString(
                          'en-US',
                        )}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-right">
                        <Link
                          href={`/payments/${payment.id}`}
                          className="text-sm font-medium text-gold hover:text-gold/80"
                        >
                          View payment
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
