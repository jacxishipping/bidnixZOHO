import { useMemo } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import { ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import StatusBadge from '@/components/StatusBadge';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useGet, useGetOne } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type InvoiceRecord = {
  id: string;
  dealerId: string;
  auctionAccountId: string | null;
  vehicleId: string | null;
  purchaseId: string | null;
  brokerId: string | null;
  customerId: string | null;
  externalInvoiceNo: string | null;
  status: string;
  subtotal: number | string | null;
  fees: number | string | null;
  total: number | string;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  auctionAccount: { id: string; platform: string } | null;
  broker: { id: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
  purchase: { id: string; vehicleId: string } | null;
  vehicle: { id: string; lotNumber: string; auctionAccountId: string | null } | null;
};

type PaymentRecord = {
  id: string;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function formatStatusLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function Metric({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, accent ? styles.metricValueAccent : null]}>{value}</Text>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export default function InvoiceDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';
  const {
    data: invoice,
    initialLoading,
    refreshing,
    error,
    refresh,
  } = useGetOne<InvoiceRecord>(`/invoices/${id}`);
  const paymentsFeed = useGet<PaymentRecord>('/payments', {
    pageSize: 20,
    params: { invoiceId: id },
  });

  const relatedPayments = useMemo(() => paymentsFeed.data?.data ?? [], [paymentsFeed.data]);
  const amountPaid = useMemo(
    () =>
      relatedPayments
        .filter((payment) => payment.status === 'posted')
        .reduce((sum, payment) => sum + Number(payment.amount), 0),
    [relatedPayments],
  );
  const balanceDue = invoice ? Math.max(Number(invoice.total) - amountPaid, 0) : 0;

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Invoice"
          subtitle="Loading billing record…"
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading invoice details…" />
      </View>
    );
  }

  if (error || !invoice) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Invoice"
          subtitle="Open invoice totals and linked payments."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="alert-circle-outline"
          message="Invoice unavailable"
          subtitle={error ?? 'This billing record could not be loaded.'}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing || paymentsFeed.refreshing}
          onRefresh={() => {
            void Promise.all([refresh(), paymentsFeed.refresh()]);
          }}
          tintColor={Colors.highlightSoft}
        />
      }
    >
      <Stack.Screen
        options={{ title: invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}` }}
      />

      <MobileHeader
        eyebrow={isCustomer ? 'My invoice' : 'Billing detail'}
        title={invoice.externalInvoiceNo ?? `Invoice ${invoice.id.slice(0, 8)}`}
        subtitle={
          isCustomer
            ? `Billing record for lot ${invoice.vehicle?.lotNumber ?? 'pending assignment'} and your account payment activity.`
            : `Billing record for ${invoice.vehicle?.lotNumber ?? 'an unlinked lot'} and ${invoice.customer?.user.name ?? 'an unassigned customer'}.`
        }
        statusText={refreshing ? 'Refreshing invoice…' : formatStatusLabel(invoice.status)}
        backLabel="Back"
        onBackPress={() => router.back()}
        aside={<StatusBadge status={invoice.status} label={formatStatusLabel(invoice.status)} />}
      />

      <View style={styles.metricGrid}>
        <Metric label="Invoice Total" value={usd.format(Number(invoice.total))} />
        <Metric label="Amount Paid" value={usd.format(amountPaid)} />
        <Metric label="Balance Due" value={usd.format(balanceDue)} accent />
        <Metric label="Payments" value={String(relatedPayments.length)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Invoice Details</Text>
        <DetailRow
          label="Subtotal"
          value={invoice.subtotal == null ? 'Restricted' : usd.format(Number(invoice.subtotal))}
        />
        <DetailRow
          label="Fees"
          value={invoice.fees == null ? 'Restricted' : usd.format(Number(invoice.fees))}
        />
        <DetailRow
          label="Due Date"
          value={invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-US') : 'Open'}
        />
        <DetailRow
          label="Issued At"
          value={
            invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('en-US') : 'Not issued'
          }
        />
        <DetailRow
          label="Paid At"
          value={invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-US') : 'Unpaid'}
        />
        <DetailRow
          label="Auction Account"
          value={
            invoice.auctionAccount
              ? `${invoice.auctionAccount.platform.toUpperCase()} · ${invoice.auctionAccount.id.slice(0, 8)}`
              : 'No account linked'
          }
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{isCustomer ? 'Account Coverage' : 'Assignment'}</Text>
        <DetailRow label="Customer" value={invoice.customer?.user.name ?? 'No customer'} />
        <DetailRow label="Customer Code" value={invoice.customer?.customerCode ?? '—'} />
        <DetailRow label="Broker" value={invoice.broker?.user.name ?? 'No broker'} />
        <DetailRow label="Vehicle" value={invoice.vehicle?.lotNumber ?? 'No lot linked'} />
        {!isCustomer ? (
          <DetailRow label="Purchase ID" value={invoice.purchase?.id ?? 'No purchase linked'} />
        ) : null}
        <DetailRow label="Created" value={new Date(invoice.createdAt).toLocaleString('en-US')} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Related Payments</Text>
        {paymentsFeed.initialLoading ? (
          <ScreenLoadingState label="Loading related payments…" />
        ) : relatedPayments.length === 0 ? (
          <EmptyState
            icon="card-outline"
            message="No payments recorded"
            subtitle="Recorded payments for this invoice will appear here."
          />
        ) : (
          <View style={styles.listGroup}>
            {relatedPayments.map((payment) => (
              <TouchableOpacity
                key={payment.id}
                style={styles.listCard}
                onPress={() => router.push(`/payments/${payment.id}`)}
              >
                <View style={styles.listTopRow}>
                  <Text style={styles.listTitle}>
                    {payment.reference ?? `Payment ${payment.id.slice(0, 8)}`}
                  </Text>
                  <Text style={styles.listAmount}>{usd.format(Number(payment.amount))}</Text>
                </View>
                <Text style={styles.listMeta}>
                  {formatStatusLabel(payment.status)} · {payment.method ?? 'Manual'}
                </Text>
                <Text style={styles.listMeta}>
                  {new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString('en-US')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingBottom: 48,
    gap: 14,
  },
  metricGrid: {
    paddingHorizontal: 16,
    gap: 10,
  },
  metricCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 4,
    ...Shadows.sm,
  },
  metricLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  metricValue: {
    ...Typography.h3,
    fontSize: 20,
    color: Colors.slate,
  },
  metricValueAccent: {
    color: Colors.highlightSoft,
  },
  card: {
    marginHorizontal: 16,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    gap: 12,
    ...Shadows.md,
  },
  cardTitle: {
    ...Typography.h4,
    color: Colors.slate,
  },
  detailRow: {
    gap: 4,
  },
  detailLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  detailValue: {
    ...Typography.h5,
    fontSize: 15,
    color: Colors.slate,
    fontWeight: '600',
  },
  listGroup: {
    gap: 10,
  },
  listCard: {
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 16,
    gap: 6,
  },
  listTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  listTitle: {
    ...Typography.h5,
    flex: 1,
    color: Colors.slate,
  },
  listAmount: {
    ...Typography.h5,
    color: Colors.slate,
  },
  listMeta: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
});
