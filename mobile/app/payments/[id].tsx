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
import { useGetOne } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type PaymentRecord = {
  id: string;
  invoiceId: string;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
  invoice: {
    id: string;
    total: number | string;
    status: string;
    auctionAccountId: string | null;
    vehicle: { auctionAccountId: string | null } | null;
  };
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function formatStatusLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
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

export default function PaymentDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';
  const {
    data: payment,
    initialLoading,
    refreshing,
    error,
    refresh,
  } = useGetOne<PaymentRecord>(`/payments/${id}`);

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Payment"
          subtitle="Loading settlement record…"
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading payment details…" />
      </View>
    );
  }

  if (error || !payment) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Payment"
          subtitle="Open payment details and linked invoice context."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="alert-circle-outline"
          message="Payment unavailable"
          subtitle={error ?? 'This settlement record could not be loaded.'}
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
          refreshing={refreshing}
          onRefresh={() => {
            void refresh();
          }}
          tintColor={Colors.highlightSoft}
        />
      }
    >
      <Stack.Screen options={{ title: payment.reference ?? `Payment ${payment.id.slice(0, 8)}` }} />

      <MobileHeader
        eyebrow={isCustomer ? 'My payment' : 'Settlement detail'}
        title={payment.reference ?? `Payment ${payment.id.slice(0, 8)}`}
        subtitle={
          isCustomer
            ? `Settlement record applied to invoice ${payment.invoice.id.slice(0, 8)} for your account.`
            : `Settlement record for ${payment.customer?.user.name ?? 'an unassigned customer'} against invoice ${payment.invoice.id.slice(0, 8)}.`
        }
        statusText={refreshing ? 'Refreshing payment…' : formatStatusLabel(payment.status)}
        backLabel="Back"
        onBackPress={() => router.back()}
        aside={<StatusBadge status={payment.status} label={formatStatusLabel(payment.status)} />}
      />

      <View style={styles.metricGrid}>
        <Metric label="Amount" value={usd.format(Number(payment.amount))} />
        <Metric label="Method" value={payment.method ?? 'Manual'} />
        <Metric label="Invoice Total" value={usd.format(Number(payment.invoice.total))} />
        <Metric
          label="Received"
          value={new Date(payment.receivedAt ?? payment.createdAt).toLocaleDateString('en-US')}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Payment Details</Text>
        <DetailRow label="Reference" value={payment.reference ?? 'No ref provided'} />
        <DetailRow label="Customer" value={payment.customer?.user.name ?? 'No customer'} />
        <DetailRow label="Customer Code" value={payment.customer?.customerCode ?? '—'} />
        <DetailRow label="Created" value={new Date(payment.createdAt).toLocaleString('en-US')} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{isCustomer ? 'Linked Invoice' : 'Linked Invoice'}</Text>
        <DetailRow label="Invoice ID" value={payment.invoice.id} />
        <DetailRow label="Invoice Status" value={formatStatusLabel(payment.invoice.status)} />
        {!isCustomer ? (
          <DetailRow
            label="Auction Account"
            value={
              payment.invoice.auctionAccountId
                ? payment.invoice.auctionAccountId.slice(0, 8)
                : 'No account linked'
            }
          />
        ) : null}
        <TouchableOpacity
          style={styles.linkButton}
          onPress={() => router.push(`/invoices/${payment.invoice.id}`)}
        >
          <Text style={styles.linkButtonText}>Open Invoice Details</Text>
        </TouchableOpacity>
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
    color: Colors.slate,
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
    color: Colors.slate,
  },
  linkButton: {
    marginTop: 6,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
    paddingVertical: 16,
    alignItems: 'center',
  },
  linkButtonText: {
    ...Typography.h5,
    color: Colors.highlightSoft,
  },
});
