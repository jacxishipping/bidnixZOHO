'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import { FileText, Mail, Printer, Receipt, RotateCcw, Wallet } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { patch, post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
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
  const userRole = useAuthStore((state) => state.user?.role);
  const canReversePayments = userRole === 'admin' || userRole === 'dealer';
  const [refreshTick, setRefreshTick] = useState(0);
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const handleEmailInvoice = async () => {
    setSendingEmail(true);
    try {
      const result = await post<{ delivered: boolean; recipient: string; message: string }, object>(
        `/invoices/${id}/send-email`,
        {},
      );
      showToast({
        title: result.delivered ? 'Invoice emailed' : 'SMTP not configured',
        description: result.message,
        variant: result.delivered ? 'success' : 'info',
      });
    } catch (emailError) {
      showToast({
        title: 'Unable to email invoice',
        description:
          emailError instanceof Error ? emailError.message : 'Could not send invoice email.',
        variant: 'error',
      });
    } finally {
      setSendingEmail(false);
    }
  };
  const {
    data: invoice,
    loading,
    error,
    errorInfo,
  } = useGet<InvoiceRecord>(`/invoices/${id}`, [refreshTick]);
  const { data: paymentsData } = useGet<PaginatedResponse<PaymentRecord>>(
    `/payments?invoiceId=${id}&limit=20&offset=0`,
    [refreshTick],
  );

  const handleReversePayment = async (payment: PaymentRecord) => {
    setReversingId(payment.id);
    try {
      await patch(`/payments/${payment.id}/status`, {
        status: 'reversed',
        reason: 'Reversed from invoice ledger',
      });
      showToast({
        title: 'Payment reversed',
        description: `Payment of ${usd.format(Number(payment.amount))} was reversed and the invoice balance was reconciled.`,
        variant: 'success',
      });
      setRefreshTick((tick) => tick + 1);
    } catch (reverseError) {
      showToast({
        title: 'Unable to reverse payment',
        description:
          reverseError instanceof Error ? reverseError.message : 'Could not update payment status.',
        variant: 'error',
      });
    } finally {
      setReversingId(null);
    }
  };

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
        <div className="border-border hidden items-center justify-between border-b pb-4 print:flex">
          <div>
            <p className="text-textPrimary text-xl font-bold tracking-tight">
              JX<span className="text-gold">bidding</span> · Invoice Statement
            </p>
            <p className="text-textSecondary text-xs">
              Generated {new Date().toLocaleDateString('en-US')}
            </p>
          </div>
          <p className="text-textPrimary text-sm font-semibold">
            {invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}`}
          </p>
        </div>

        <PageHeader
          title={invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}`}
          description={`Billing record for ${invoice.vehicle?.lotNumber ?? 'an unlinked lot'} and ${invoice.customer?.user.name ?? 'an unassigned customer'}.`}
          breadcrumbs={breadcrumbs}
          actions={
            <div className="flex items-center gap-2">
              {canReversePayments ? (
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2 print:hidden"
                  disabled={sendingEmail}
                  onClick={() => void handleEmailInvoice()}
                >
                  <Mail size={15} />
                  {sendingEmail ? 'Sending...' : 'Email Invoice'}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="gap-2 print:hidden"
                onClick={() => window.print()}
              >
                <Printer size={15} />
                Download / Print PDF
              </Button>
              <StatusBadge
                label={formatStatusLabel(invoice.status)}
                tone={invoiceToneMap[invoice.status]}
              />
            </div>
          }
        />

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <p className="text-textSecondary text-sm">Invoice Total</p>
            <p className="text-textPrimary mt-2 text-3xl font-semibold">
              {usd.format(Number(invoice.total))}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-textSecondary text-sm">Amount Paid</p>
            <p className="text-textPrimary mt-2 text-3xl font-semibold">{usd.format(amountPaid)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-textSecondary text-sm">Balance Due</p>
            <p className="text-gold mt-2 text-3xl font-semibold">{usd.format(balanceDue)}</p>
          </Card>
          <Card className="p-5">
            <p className="text-textSecondary text-sm">Related Payments</p>
            <p className="text-textPrimary mt-2 text-3xl font-semibold">{relatedPayments.length}</p>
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
                <p className="text-textSecondary text-sm">Subtotal</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.subtotal == null ? 'Restricted' : usd.format(Number(invoice.subtotal))}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Fees</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.fees == null ? 'Restricted' : usd.format(Number(invoice.fees))}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Due Date</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-US') : 'Open'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Issued At</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.issuedAt
                    ? new Date(invoice.issuedAt).toLocaleDateString('en-US')
                    : 'Not issued'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Paid At</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-US') : 'Unpaid'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Auction Account</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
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
                <p className="text-textSecondary text-sm">Customer</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.customer?.user.name ?? 'No customer'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Customer Code</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.customer?.customerCode ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Broker</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.broker?.user.name ?? 'No broker'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Vehicle</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
                  {invoice.vehicle?.lotNumber ?? 'No lot linked'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Purchase ID</p>
                <p className="text-textPrimary mt-1 break-all text-sm font-medium">
                  {invoice.purchase?.id ?? 'No purchase linked'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Created</p>
                <p className="text-textPrimary mt-1 text-lg font-semibold">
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
                        className="border-border text-textSecondary border-b px-3 py-3 text-xs font-semibold uppercase tracking-wider"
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
                    <td colSpan={6} className="text-textSecondary px-3 py-6 text-center">
                      No payments recorded for this invoice yet.
                    </td>
                  </tr>
                ) : (
                  relatedPayments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-background/70 transition-colors">
                      <td className="border-border border-b px-3 py-3">
                        <StatusBadge
                          label={formatStatusLabel(payment.status)}
                          tone={paymentToneMap[payment.status]}
                        />
                      </td>
                      <td className="border-border text-textPrimary border-b px-3 py-3 font-medium">
                        {usd.format(Number(payment.amount))}
                      </td>
                      <td className="border-border text-textSecondary border-b px-3 py-3">
                        {payment.method ?? 'Manual'}
                      </td>
                      <td className="border-border text-textSecondary border-b px-3 py-3">
                        {payment.reference ?? 'No ref'}
                      </td>
                      <td className="border-border text-textSecondary border-b px-3 py-3">
                        {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString(
                          'en-US',
                        )}
                      </td>
                      <td className="border-border border-b px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-3 print:hidden">
                          {canReversePayments && payment.status === 'posted' ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-xs"
                              disabled={reversingId === payment.id}
                              onClick={() => void handleReversePayment(payment)}
                            >
                              <RotateCcw size={12} />
                              {reversingId === payment.id ? 'Reversing...' : 'Reverse'}
                            </Button>
                          ) : null}
                          <Link
                            href={`/payments/${payment.id}`}
                            className="text-gold hover:text-gold/80 text-sm font-medium"
                          >
                            View payment
                          </Link>
                        </div>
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
