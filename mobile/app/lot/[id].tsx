import { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Image,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Colors from '../../constants/colors';
import MobileHeader from '../../components/MobileHeader';
import EmptyState from '../../components/EmptyState';
import { useAuthStore } from '../../store/auth-store';
import { useGetOne } from '../../hooks/useApi';

type VehicleBid = {
  id: string;
  amount: number | string;
  status: string;
  createdAt: string;
  broker?: {
    id: string;
    user?: {
      name: string;
    };
  } | null;
  customer?: {
    id: string;
    user?: {
      name: string;
    };
  } | null;
};

type VehiclePurchase = {
  id: string;
  finalPrice: number | string;
  fees: number | string;
  totalCost: number | string;
  createdAt: string;
  invoice?: {
    id: string;
    externalInvoiceNo: string | null;
    status: string;
    subtotal: number | string | null;
    fees: number | string | null;
    total: number | string;
    amountPaid: number;
    balanceDue: number;
    dueAt: string | null;
    paymentsCount: number;
  } | null;
};

type VehicleDetail = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  platform: 'copart' | 'iaai';
  status: string;
  dealerId: string;
  brokerId: string;
  customerId: string;
  imageUrl?: string | null;
  createdAt: string;
  purchase?: VehiclePurchase | null;
  bids?: VehicleBid[];
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function formatStatusLabel(status: string) {
  return status === 'won' ? 'Purchased' : status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function getDetailCopy(role: string | undefined) {
  if (role === 'customer') {
    return {
      eyebrow: 'Vehicle record',
      subtitle: 'Review the vehicle record, purchase pricing, and recent auction activity visible to your account.',
    };
  }

  return {
    eyebrow: 'Purchased inventory',
    subtitle: 'Review purchase pricing, assignment details, and the recent auction activity tied to this vehicle.',
  };
}

export default function LotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const copy = useMemo(() => getDetailCopy(userRole), [userRole]);
  const { data: vehicle, initialLoading, refreshing, error, refresh } = useGetOne<VehicleDetail>(`/vehicles/${id}`);

  const vehicleName = [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(' ') || (vehicle ? `Lot ${vehicle.lotNumber}` : 'Vehicle');
  const purchaseRecordedDate = vehicle?.purchase?.createdAt ?? vehicle?.auctionDate ?? vehicle?.createdAt;
  const bids = vehicle?.bids ?? [];
  const invoiceSummary = vehicle?.purchase?.invoice ?? null;

  if (initialLoading) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
          </View>
          <Text style={styles.feedbackTitle}>Loading vehicle</Text>
          <Text style={styles.feedbackText}>Pulling pricing, assignment, and activity details for this inventory record.</Text>
        </View>
      </View>
    );
  }

  if (error || !vehicle) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
          </View>
          <Text style={styles.feedbackTitle}>Vehicle unavailable</Text>
          <Text style={styles.errorText}>{error || 'Vehicle not found.'}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => { void refresh(); }}>
            <Text style={styles.primaryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <Stack.Screen options={{ title: vehicleName }} />

      <Image source={{ uri: vehicle.imageUrl || 'https://via.placeholder.com/400' }} style={styles.image} />

      <View style={styles.detailsContainer}>
        <MobileHeader
          eyebrow={copy.eyebrow}
          title={vehicleName}
          subtitle={copy.subtitle}
          statusText={refreshing ? 'Refreshing record...' : formatStatusLabel(vehicle.status)}
          backLabel="Back"
          onBackPress={() => router.back()}
        />

        <View style={styles.metricRow}>
          <MetricCard label="Status" value={formatStatusLabel(vehicle.status)} />
          <MetricCard label="Platform" value={vehicle.platform.toUpperCase()} />
          <MetricCard label="Est. Value" value={vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'} />
          <MetricCard label="Recorded" value={purchaseRecordedDate ? new Date(purchaseRecordedDate).toLocaleDateString('en-US') : '—'} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Purchase Ledger</Text>
          {vehicle.purchase ? (
            <>
              <View style={styles.ledgerGrid}>
                <LedgerItem label="Final Price" value={usd.format(Number(vehicle.purchase.finalPrice))} />
                <LedgerItem label="Fees" value={usd.format(Number(vehicle.purchase.fees))} />
                <LedgerItem label="Total Cost" value={usd.format(Number(vehicle.purchase.totalCost))} accent />
                <LedgerItem label="Recorded At" value={new Date(vehicle.purchase.createdAt).toLocaleDateString('en-US')} />
              </View>

              {invoiceSummary ? (
                <View style={styles.billingCard}>
                  <View style={styles.billingHeaderRow}>
                    <View style={styles.billingHeaderCopy}>
                      <Text style={styles.billingTitle}>Billing Snapshot</Text>
                      <Text style={styles.supportingText}>Invoice totals and posted payment progress for this purchase.</Text>
                    </View>
                    <StatusChip status={invoiceSummary.status} />
                  </View>

                  <View style={styles.ledgerGrid}>
                    <LedgerItem label="Invoice Total" value={usd.format(Number(invoiceSummary.total))} />
                    <LedgerItem label="Amount Paid" value={usd.format(Number(invoiceSummary.amountPaid))} />
                    <LedgerItem label="Balance Due" value={usd.format(Number(invoiceSummary.balanceDue))} accent />
                    <LedgerItem label="Payments Recorded" value={String(invoiceSummary.paymentsCount)} />
                  </View>

                  <View style={styles.ledgerGrid}>
                    <LedgerItem label="Invoice Number" value={invoiceSummary.externalInvoiceNo ?? 'Internal draft'} />
                    <LedgerItem label="Subtotal" value={invoiceSummary.subtotal == null ? '—' : usd.format(Number(invoiceSummary.subtotal))} />
                    <LedgerItem label="Invoice Fees" value={invoiceSummary.fees == null ? '—' : usd.format(Number(invoiceSummary.fees))} />
                    <LedgerItem label="Due Date" value={invoiceSummary.dueAt ? new Date(invoiceSummary.dueAt).toLocaleDateString('en-US') : 'Open'} />
                  </View>

                  <TouchableOpacity style={styles.secondaryButton} onPress={() => router.push(`/invoices/${invoiceSummary.id}`)}>
                    <Text style={styles.secondaryButtonText}>Open Invoice Details</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.supportingText}>Billing totals have not been attached to this purchase yet.</Text>
              )}
            </>
          ) : (
            <Text style={styles.supportingText}>Purchase pricing has not been recorded yet for this vehicle.</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Vehicle Profile</Text>
          <View style={styles.profileGrid}>
            <ProfileItem label="VIN" value={vehicle.vin} />
            <ProfileItem label="Location" value={vehicle.location} />
            <ProfileItem label="Title Code" value={vehicle.titleCode} />
            <ProfileItem label="Odometer" value={vehicle.odometer} />
            <ProfileItem label="Auction Date" value={vehicle.auctionDate ? new Date(vehicle.auctionDate).toLocaleDateString('en-US') : null} />
            <ProfileItem label="Damage" value={vehicle.damage} />
          </View>
          {vehicle.description ? <Text style={styles.notesText}>{vehicle.description}</Text> : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Inventory Assignment</Text>
          <View style={styles.profileGrid}>
            <ProfileItem label="Vehicle ID" value={vehicle.id} />
            <ProfileItem label="Dealer ID" value={vehicle.dealerId} />
            <ProfileItem label="Broker ID" value={vehicle.brokerId} />
            <ProfileItem label="Customer ID" value={vehicle.customerId} />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Auction Activity</Text>
          {bids.length === 0 ? (
            <Text style={styles.supportingText}>No auction activity is attached to this record yet.</Text>
          ) : (
            <View style={styles.activityList}>
              {bids.map((bid) => (
                <View key={bid.id} style={styles.activityCard}>
                  <View style={styles.activityTopRow}>
                    <Text style={styles.activityAmount}>{usd.format(Number(bid.amount))}</Text>
                    <Text style={styles.activityStatus}>{formatStatusLabel(bid.status)}</Text>
                  </View>
                  <Text style={styles.activityMeta}>Broker: {bid.broker?.user?.name ?? bid.broker?.id ?? '—'}</Text>
                  <Text style={styles.activityMeta}>Customer: {bid.customer?.user?.name ?? bid.customer?.id ?? '—'}</Text>
                  <Text style={styles.activityTime}>{new Date(bid.createdAt).toLocaleString('en-US')}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function LedgerItem({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.ledgerItem}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.ledgerValue, accent ? styles.ledgerValueAccent : null]}>{value}</Text>
    </View>
  );
}

function ProfileItem({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={styles.profileItem}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.profileValue}>{value || '—'}</Text>
    </View>
  );
}

function StatusChip({ status }: { status: string }) {
  const chipTone =
    status === 'paid'
      ? styles.statusChipSuccess
      : status === 'overdue'
        ? styles.statusChipDanger
        : status === 'partially_paid'
          ? styles.statusChipHighlight
          : status === 'issued'
            ? styles.statusChipWarning
            : styles.statusChipMuted;

  return (
    <View style={[styles.statusChip, chipTone]}>
      <Text style={styles.statusChipText}>{formatStatusLabel(status)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  contentContainer: {
    paddingBottom: 48,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 20,
  },
  image: {
    width: '100%',
    height: 280,
    backgroundColor: Colors.surfaceRaised,
  },
  detailsContainer: {
    padding: 20,
    gap: 16,
  },
  metricRow: {
    gap: 10,
  },
  metricCard: {
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  metricValue: {
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  cardTitle: {
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  ledgerGrid: {
    gap: 12,
  },
  ledgerItem: {
    gap: 4,
  },
  ledgerValue: {
    fontSize: 17,
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  ledgerValueAccent: {
    color: Colors.highlightSoft,
  },
  billingCard: {
    marginTop: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 12,
  },
  billingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  billingHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  billingTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  profileGrid: {
    gap: 12,
  },
  profileItem: {
    gap: 4,
  },
  profileValue: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  notesText: {
    fontSize: 14,
    lineHeight: 22,
    color: Colors.textSecondary,
  },
  supportingText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
  },
  activityList: {
    gap: 10,
  },
  activityCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 6,
  },
  activityTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  activityAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  activityStatus: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  activityMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  activityTime: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  secondaryButton: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    paddingHorizontal: 18,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  statusChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  statusChipSuccess: {
    backgroundColor: Colors.successLight,
    borderColor: Colors.successLight,
  },
  statusChipDanger: {
    backgroundColor: Colors.dangerLight,
    borderColor: Colors.dangerLight,
  },
  statusChipWarning: {
    backgroundColor: Colors.warningLight,
    borderColor: Colors.warningLight,
  },
  statusChipHighlight: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: Colors.highlightSoftLight,
  },
  statusChipMuted: {
    backgroundColor: Colors.surfaceRaised,
    borderColor: Colors.border,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  errorText: {
    color: Colors.textSecondary,
    marginBottom: 2,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  feedbackIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    fontSize: 20,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  feedbackText: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});