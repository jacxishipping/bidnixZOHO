'use client';

import Link from 'next/link';
import { use, useEffect } from 'react';
import { notFound } from 'next/navigation';
import { CreditCard, FileText, Receipt } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import type { InvoiceRecord, PaymentRecord } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const paymentToneMap = {
  pending: 'warning',
  posted: 'success',
  failed: 'danger',
  reversed: 'muted',
} as const;

const invoiceToneMap = {
  draft: 'muted',
  issued: 'warning',
  partially_paid: 'highlight',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'muted',
} as const;

const formatStatusLabel = (status: string) => status.replace(/_/g, ' ');

export default function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const { data: payment, loading, error, errorInfo } = useGet<PaymentRecord>(`/payments/${id}`);
  const { data: invoice } = useGet<InvoiceRecord>(
    payment?.invoice?.id ? `/invoices/${payment.invoice.id}` : null,
  );

  useEffect(() => {
    if (error) {
      showToast({ title: 'Unable to load payment', description: error, variant: 'error' });
    }
  }, [error, showToast]);

  if (!loading && errorInfo?.status === 404) notFound();
  if (loading && !payment) {
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  }
  if (error && !payment) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load payment" message={error} />
      </AppShell>
    );
  }
  if (!payment) {
    return null;
  }

  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Payments', href: '/payments' },
    { label: payment.reference ?? `Payment ${payment.id.slice(0, 8)}` },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={payment.reference ?? `Payment ${payment.id.slice(0, 8)}`}
          description={`Settlement record for ${payment.customer?.user.name ?? 'an unassigned customer'} against invoice ${payment.invoice.id.slice(0, 8)}.`}
          breadcrumbs={breadcrumbs}
          actions={
            <StatusBadge
              label={formatStatusLabel(payment.status)}
              tone={paymentToneMap[payment.status]}
            />
          }
        />

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Amount</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {usd.format(Number(payment.amount))}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Method</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {payment.method ?? 'Manual'}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Invoice Total</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {usd.format(Number(payment.invoice.total))}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Received</p>
            <p className="mt-2 text-3xl font-semibold text-textPrimary">
              {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString('en-US')}
            </p>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <CreditCard size={16} className="text-textSecondary" />
              <h2 className="text-base font-semibold">Payment Details</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Reference</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {payment.reference ?? 'No ref provided'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {payment.customer?.user.name ?? 'No customer'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer Code</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {payment.customer?.customerCode ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Created</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {new Date(payment.createdAt).toLocaleString('en-US')}
                </p>
              </div>
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <FileText size={16} className="text-textSecondary" />
              <h2 className="text-base font-semibold">Linked Invoice</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Invoice ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                  {payment.invoice.id}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Invoice Status</p>
                <div className="mt-1">
                  <StatusBadge
                    label={formatStatusLabel(payment.invoice.status)}
                    tone={invoiceToneMap[payment.invoice.status]}
                  />
                </div>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Auction Account</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {payment.invoice.auctionAccountId
                    ? payment.invoice.auctionAccountId.slice(0, 8)
                    : 'No account linked'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Linked Lot</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice?.vehicle?.lotNumber ?? 'Not loaded'}
                </p>
              </div>
            </div>
            <div className="pt-2">
              <Link
                href={`/invoices/${payment.invoice.id}`}
                className="text-sm font-medium text-gold hover:text-gold/80"
              >
                Open invoice details
              </Link>
            </div>
          </Card>
        </div>

        {invoice ? (
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Receipt size={16} className="text-textSecondary" />
              <h2 className="text-base font-semibold">Invoice Billing Context</h2>
            </div>
            <div className="grid gap-4 md:grid-cols-4">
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
                <p className="text-sm text-textSecondary">Invoice Total</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {usd.format(Number(invoice.total))}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Due Date</p>
                <p className="mt-1 text-lg font-semibold text-textPrimary">
                  {invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-US') : 'Open'}
                </p>
              </div>
            </div>
          </Card>
        ) : null}
      </section>
    </AppShell>
  );
}
