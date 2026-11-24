import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import ProgressiveImage from './ProgressiveImage';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const relativeTime = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
};

const statusLeftBorderColor: Record<string, string> = {
  won: Colors.success,
  lost: Colors.danger,
  outbid: Colors.warning,
  pending: Colors.highlightSoft,
  submitted: Colors.highlightSoft,
  cancelled: Colors.textMuted,
};

export interface BidCardItem {
  id: string;
  /** null means the amount is hidden by policy — rendered as a lock icon. */
  amount: number | string | null;
  vehicleId: string;
  brokerId?: string;
  customerId?: string;
  status: string;
  createdAt: string;
  vehicle?: {
    id: string;
    lotNumber: string;
    year?: number | null;
    make?: string | null;
    model?: string | null;
    imageUrl?: string | null;
  };
  broker?: {
    id: string;
    name: string;
  } | null;
  customer?: {
    id: string;
    name: string;
  } | null;
  submittedBy?: {
    id: string;
    name: string;
    email?: string;
  } | null;
}

interface Props {
  bid: BidCardItem;
  onPress?: () => void;
  showSubmittedByEmail?: boolean;
}

export const BidCard = ({ bid, onPress, showSubmittedByEmail = false }: Props) => {
  const vehicleName = [bid.vehicle?.year, bid.vehicle?.make, bid.vehicle?.model]
    .filter(Boolean)
    .join(' ');
  const accentColor = statusLeftBorderColor[bid.status] ?? Colors.textMuted;
  const winning = bid.status === 'won' || bid.status === 'submitted';
  const losing = bid.status === 'outbid' || bid.status === 'lost';
  const amountDisplay = bid.amount == null ? null : usd.format(Number(bid.amount));
  const submittedByLabel = bid.submittedBy?.name ?? null;
  const submittedByEmail = showSubmittedByEmail ? (bid.submittedBy?.email ?? null) : null;

  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftWidth: 3, borderLeftColor: accentColor }]}
      activeOpacity={onPress ? 0.75 : 1}
      onPress={onPress}
    >
      <ProgressiveImage
        uri={bid.vehicle?.imageUrl}
        style={styles.thumbWrap}
        imageStyle={styles.thumb}
        placeholderLabel="No photo"
      />
      <View style={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.eyebrow}>Bid activity</Text>
            <Text style={styles.vehicleName} numberOfLines={1}>
              {vehicleName || 'Tracked vehicle'}
            </Text>
          </View>
          <View style={styles.priceBlock}>
            <Text style={styles.priceLabel}>Current bid</Text>
            {amountDisplay !== null ? (
              <Text style={styles.amount}>{amountDisplay}</Text>
            ) : (
              <View style={styles.maskedAmountRow}>
                <Ionicons name="lock-closed" size={12} color={Colors.textMuted} />
                <Text style={styles.maskedAmountText}>Hidden</Text>
              </View>
            )}
          </View>
        </View>
        {bid.vehicle?.lotNumber ? (
          <View style={styles.lotRow}>
            <Text style={styles.lotText}>
              Lot <Text style={styles.lotNum}>{bid.vehicle.lotNumber}</Text>
            </Text>
          </View>
        ) : null}
        <Text style={styles.locationText} numberOfLines={1}>
          {bid.vehicle?.make && bid.vehicle?.model
            ? `${bid.vehicle.make} ${bid.vehicle.model}`
            : 'Vehicle details available on lot screen'}
        </Text>
        {submittedByLabel ? (
          <View style={styles.submittedByRow}>
            <Text style={styles.submittedByLabel}>Submitted by</Text>
            <Text style={styles.submittedByValue} numberOfLines={1}>
              {submittedByLabel}
            </Text>
            {submittedByEmail ? (
              <Text style={styles.submittedByEmail} numberOfLines={1}>
                {submittedByEmail}
              </Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.metaRow}>
          <View
            style={[
              styles.statePill,
              winning && styles.statePillWinning,
              losing && styles.statePillLosing,
            ]}
          >
            <Text style={[styles.statePillText, winning && styles.statePillTextDark]}>
              {winning ? 'Winning!' : losing ? 'Outbid!' : formatStatusLabel(bid.status)}
            </Text>
          </View>
          <Text style={styles.time}>{relativeTime(bid.createdAt)}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

function formatStatusLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export default BidCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: 'row',
    overflow: 'hidden',
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 12,
    ...Shadows.md,
  },
  thumbWrap: {
    width: 96,
    height: 80,
    borderRadius: 10,
  },
  thumb: {},
  content: {
    flex: 1,
    gap: 6,
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  priceBlock: {
    alignItems: 'flex-end',
    gap: 2,
  },
  priceLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  amount: {
    ...Typography.bidSm,
    color: Colors.slate,
  },
  lotRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lotText: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  lotNum: {
    color: Colors.slate,
    fontWeight: '700',
  },
  vehicleName: {
    flex: 1,
    ...Typography.h5,
    color: Colors.slate,
  },
  locationText: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  submittedByRow: {
    gap: 2,
    marginTop: 2,
  },
  submittedByLabel: {
    ...Typography.eyebrow,
    color: Colors.textMuted,
  },
  submittedByValue: {
    ...Typography.bodySm,
    color: Colors.slate,
    fontWeight: '600',
  },
  submittedByEmail: {
    ...Typography.labelSm,
    color: Colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  statePill: {
    minWidth: 100,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statePillWinning: {
    backgroundColor: 'rgba(39,174,96,0.12)',
    borderColor: 'rgba(39,174,96,0.18)',
  },
  statePillLosing: {
    backgroundColor: 'rgba(231,76,60,0.12)',
    borderColor: 'rgba(231,76,60,0.18)',
  },
  statePillText: {
    color: Colors.slate,
    ...Typography.label,
    textAlign: 'center',
  },
  statePillTextDark: {
    color: Colors.success,
  },
  time: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
  maskedAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  maskedAmountText: {
    fontSize: 13,
    color: Colors.textMuted,
    fontWeight: '600',
  },
});
