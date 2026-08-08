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
import { useGetOne } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type BidRecord = {
  id: string;
  amount: number | string;
  vehicleId: string;
  brokerId: string;
  customerId: string;
  status: string;
  createdAt: string;
  auctionAccountId?: string | null;
  accessGrantId?: string | null;
  enteredByUserId?: string | null;
  submittedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
};

type VehicleRecord = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  platform: string;
  vin?: string | null;
  location?: string | null;
  estimatedValue?: number | null;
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

export default function BidDetailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';
  const {
    data: bid,
    initialLoading,
    refreshing,
    error,
    refresh,
  } = useGetOne<BidRecord>(`/bids/${id}`);
  const vehicleFeed = useGetOne<VehicleRecord>(bid?.vehicleId ? `/vehicles/${bid.vehicleId}` : null);

  const vehicleName = useMemo(() => {
    if (!vehicleFeed.data) {
      return bid?.vehicleId ?? 'Vehicle';
    }

    return (
      [vehicleFeed.data.year, vehicleFeed.data.make, vehicleFeed.data.model]
        .filter(Boolean)
        .join(' ') || `Lot ${vehicleFeed.data.lotNumber}`
    );
  }, [bid?.vehicleId, vehicleFeed.data]);

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}> 
        <MobileHeader
          title="Bid"
          subtitle="Loading bid details…"
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading bid details…" />
      </View>
    );
  }

  if (error || !bid) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}> 
        <MobileHeader
          title="Bid"
          subtitle="Open bid details and linked vehicle context."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="alert-circle-outline"
          message="Bid unavailable"
          subtitle={error ?? 'This bid record could not be loaded.'}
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
          refreshing={refreshing || vehicleFeed.refreshing}
          onRefresh={() => {
            void Promise.all([refresh(), vehicleFeed.refresh()]);
          }}
          tintColor={Colors.highlightSoft}
        />
      }
    >
      <Stack.Screen options={{ title: `Bid ${bid.id.slice(0, 8)}` }} />

      <MobileHeader
        eyebrow={isCustomer ? 'My bid' : 'Bid detail'}
        title={`Bid ${bid.id.slice(0, 8)}`}
        subtitle={
          isCustomer
            ? `Review the bid placed for ${vehicleFeed.data?.lotNumber ? `lot ${vehicleFeed.data.lotNumber}` : 'your assigned vehicle'} and its current status.`
            : `Review bid attribution, shared account context, and the linked vehicle for ${vehicleFeed.data?.lotNumber ? `lot ${vehicleFeed.data.lotNumber}` : 'this record'}.`
        }
        statusText={refreshing ? 'Refreshing bid…' : formatStatusLabel(bid.status)}
        backLabel="Back"
        onBackPress={() => router.back()}
        aside={<StatusBadge status={bid.status} label={formatStatusLabel(bid.status)} />}
      />

      <View style={styles.metricGrid}>
        <Metric label="Bid Amount" value={usd.format(Number(bid.amount))} accent />
        <Metric label="Status" value={formatStatusLabel(bid.status)} />
        <Metric
          label="Created"
          value={new Date(bid.createdAt).toLocaleDateString('en-US')}
        />
        <Metric label="Vehicle" value={vehicleFeed.data?.lotNumber ?? 'Pending link'} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Bid Details</Text>
        <DetailRow label="Bid ID" value={bid.id} />
        <DetailRow label="Broker ID" value={bid.brokerId} />
        <DetailRow label="Customer ID" value={bid.customerId} />
        <DetailRow label="Auction Account" value={bid.auctionAccountId ?? 'Not linked'} />
        <DetailRow label="Access Grant" value={bid.accessGrantId ?? 'No grant attached'} />
        <DetailRow label="Submitted By" value={bid.submittedBy?.name ?? 'System / Unknown'} />
        {!isCustomer ? (
          <DetailRow label="Submitter Email" value={bid.submittedBy?.email ?? 'No user attached'} />
        ) : null}
        <DetailRow label="Submitter User ID" value={bid.enteredByUserId ?? 'No user attached'} />
        <DetailRow label="Created At" value={new Date(bid.createdAt).toLocaleString('en-US')} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Linked Vehicle</Text>
        <DetailRow label="Vehicle" value={vehicleName} />
        <DetailRow label="Lot Number" value={vehicleFeed.data?.lotNumber ?? 'Unavailable'} />
        <DetailRow label="Platform" value={vehicleFeed.data?.platform?.toUpperCase() ?? '—'} />
        <DetailRow label="VIN" value={vehicleFeed.data?.vin ?? '—'} />
        <DetailRow label="Location" value={vehicleFeed.data?.location ?? '—'} />
        <DetailRow
          label="Estimated Value"
          value={
            vehicleFeed.data?.estimatedValue != null
              ? usd.format(vehicleFeed.data.estimatedValue)
              : '—'
          }
        />

        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => router.push(`/lot/${bid.vehicleId}`)}
        >
          <Text style={styles.primaryButtonText}>Open Linked Lot</Text>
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
    paddingBottom: Spacing.xxxl,
    gap: Spacing.lg,
  },
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  metricCard: {
    flexGrow: 1,
    minWidth: '45%',
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: 4,
    ...Shadows.sm,
  },
  metricLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  metricValue: {
    ...Typography.h4,
    color: Colors.slate,
  },
  metricValueAccent: {
    color: Colors.highlightSoft,
  },
  card: {
    marginHorizontal: Spacing.lg,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
    gap: Spacing.sm,
    ...Shadows.sm,
  },
  cardTitle: {
    ...Typography.h5,
    color: Colors.slate,
    marginBottom: Spacing.xs,
  },
  detailRow: {
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    gap: 4,
  },
  detailLabel: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
  detailValue: {
    ...Typography.bodySm,
    color: Colors.slate,
  },
  primaryButton: {
    marginTop: Spacing.md,
    borderRadius: Spacing.lg,
    backgroundColor: Colors.highlightSoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
  },
  primaryButtonText: {
    ...Typography.label,
    color: Colors.textInverse,
  },
});