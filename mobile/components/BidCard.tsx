import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBadge } from './StatusBadge';
import { Colors } from '../constants/colors';
import ProgressiveImage from './ProgressiveImage';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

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
  amount: number | string;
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
}

interface Props {
  bid: BidCardItem;
  onPress?: () => void;
}

export const BidCard = ({ bid, onPress }: Props) => {
  const vehicleName = [bid.vehicle?.year, bid.vehicle?.make, bid.vehicle?.model].filter(Boolean).join(' ');
  const accentColor = statusLeftBorderColor[bid.status] ?? Colors.textMuted;
  const winning = bid.status === 'won' || bid.status === 'submitted';
  const losing = bid.status === 'outbid' || bid.status === 'lost';

  return (
    <TouchableOpacity
      style={[styles.card, { borderLeftColor: accentColor }]}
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
          <Text style={styles.vehicleName} numberOfLines={1}>{vehicleName || 'Tracked vehicle'}</Text>
          <View style={styles.priceBlock}>
            <Text style={styles.priceLabel}>Current Bid:</Text>
            <Text style={styles.amount}>{usd.format(Number(bid.amount))}</Text>
          </View>
        </View>
        {bid.vehicle?.lotNumber ? (
          <View style={styles.lotRow}>
            <Text style={styles.lotText}>
              Lot: <Text style={styles.lotNum}>{bid.vehicle.lotNumber}</Text>
            </Text>
          </View>
        ) : null}
        <Text style={styles.locationText} numberOfLines={1}>{bid.vehicle?.make && bid.vehicle?.model ? `${bid.vehicle.make} ${bid.vehicle.model}` : 'Vehicle details available on lot screen'}</Text>
        <View style={styles.metaRow}>
          <View style={[styles.statePill, winning && styles.statePillWinning, losing && styles.statePillLosing]}>
            <Text style={[styles.statePillText, winning && styles.statePillTextDark]}>{winning ? 'Winning!' : losing ? 'Outbid!' : formatStatusLabel(bid.status)}</Text>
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
    backgroundColor: Colors.cardPressed,
    borderRadius: 0,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    borderLeftWidth: 0,
    flexDirection: 'row',
    overflow: 'hidden',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 12,
  },
  thumbWrap: {
    width: 100,
    height: 74,
    borderRadius: 0,
  },
  thumb: {},
  content: {
    flex: 1,
    gap: 4,
    justifyContent: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  priceBlock: {
    alignItems: 'flex-end',
  },
  priceLabel: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.white,
  },
  lotRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lotText: {
    fontSize: 12,
    color: Colors.white,
  },
  lotNum: {
    color: Colors.white,
    fontWeight: '500',
  },
  vehicleName: {
    flex: 1,
    fontSize: 15,
    color: Colors.white,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  locationText: {
    fontSize: 12,
    color: Colors.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  statePill: {
    minWidth: 112,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 2,
    backgroundColor: Colors.cardAlt,
  },
  statePillWinning: {
    backgroundColor: '#9dcb43',
  },
  statePillLosing: {
    backgroundColor: '#e24b4b',
  },
  statePillText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  statePillTextDark: {
    color: Colors.background,
  },
  time: {
    fontSize: 11,
    color: Colors.textPrimary,
  },
});

