import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBadge } from './StatusBadge';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import ProgressiveImage from './ProgressiveImage';

export interface VehicleCardItem {
  id: string;
  lotNumber: string;
  platform: string;
  status: string;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  estimatedValue?: number | null;
  imageUrl?: string | null;
  imageUrls?: string[];
  location?: string | null;
  saleTitle?: string | null;
  auctionDate?: string | null;
  sellerHighlights?: string[];
  damage?: string | null;
  odometer?: string | null;
  dealerId?: string;
  brokerId?: string;
  customerId?: string;
  createdAt?: string;
}

interface Props {
  vehicle: VehicleCardItem;
  /** Navigate to detail / trigger action */
  onPress?: () => void;
  /** Legacy bid shortcut */
  onPlaceBid?: (vehicle: VehicleCardItem) => void;
  watchlisted?: boolean;
}

const cleanSaleTitle = (value?: string | null) =>
  value?.replace(/\s*\|\s*Copart$/i, '').trim() ?? null;

const formatSaleLabel = (value?: string | null): { label: string; urgent: boolean } => {
  if (!value) {
    return { label: 'Sale date pending', urgent: false };
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return { label: 'Sale date pending', urgent: false };
  }

  const diffDays = Math.round((parsed.getTime() - Date.now()) / 86_400_000);

  if (diffDays === 0) {
    return { label: 'Selling today', urgent: true };
  }

  if (diffDays === 1) {
    return { label: 'Tomorrow', urgent: true };
  }

  if (diffDays > 1 && diffDays <= 7) {
    return { label: `In ${diffDays} days`, urgent: false };
  }

  return { label: parsed.toLocaleDateString(), urgent: false };
};

const formatValue = (n: number) => {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
};

export const VehicleCard = ({ vehicle, onPress, onPlaceBid, watchlisted = false }: Props) => {
  const vehicleName = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ');
  const photoCount = Array.from(
    new Set([vehicle.imageUrl, ...(vehicle.imageUrls ?? [])].filter(Boolean)),
  ).length;
  const { label: auctionLabel, urgent: auctionUrgent } = formatSaleLabel(vehicle.auctionDate);
  const saleTitle = cleanSaleTitle(vehicle.saleTitle);
  const subtitle =
    saleTitle || vehicle.sellerHighlights?.slice(0, 2).join(' · ') || vehicle.location || null;

  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={onPress ? 0.78 : 1}>
      {/* Hero Image */}
      <ProgressiveImage
        uri={vehicle.imageUrl}
        style={styles.imageWrap}
        imageStyle={styles.image}
        placeholderLabel="No photo"
      >
        {/* Top-left: watching badge */}
        {watchlisted ? (
          <View style={[styles.imgBadge, styles.imgBadgeLeft, styles.watchBadge]}>
            <Ionicons name="heart" size={10} color={Colors.background} />
            <Text style={styles.imgBadgeText}>Watching</Text>
          </View>
        ) : null}

        {/* Top-right: photo count */}
        {photoCount > 0 ? (
          <View style={[styles.imgBadge, styles.imgBadgeRight, styles.photoBadge]}>
            <Ionicons name="images-outline" size={11} color={Colors.white} />
            <Text style={styles.imgBadgeText}>{photoCount}</Text>
          </View>
        ) : null}

        {/* Bottom: auction date ribbon */}
        <View style={styles.imageFooter}>
          <View style={[styles.auctionChip, auctionUrgent && styles.auctionChipUrgent]}>
            <Ionicons
              name={auctionUrgent ? 'flash' : 'calendar-outline'}
              size={10}
              color={auctionUrgent ? Colors.background : Colors.textPrimary}
            />
            <Text style={[styles.auctionChipText, auctionUrgent && styles.auctionChipTextUrgent]}>
              {auctionLabel}
            </Text>
          </View>
        </View>
      </ProgressiveImage>

      {/* Card body */}
      <View style={styles.body}>
        {/* Header row: lot# + platform */}
        <View style={styles.headerRow}>
          <View style={styles.lotRow}>
            <Text style={styles.lotNumber}>#{vehicle.lotNumber}</Text>
          </View>
          <Text style={styles.platform}>{vehicle.platform.toUpperCase()}</Text>
        </View>

        {/* Vehicle name */}
        {vehicleName ? (
          <Text style={styles.vehicleName} numberOfLines={1}>
            {vehicleName}
          </Text>
        ) : (
          <Text style={styles.vehicleNamePlaceholder}>Vehicle details pending</Text>
        )}

        {/* Location + subtitle */}
        <View style={styles.metaLine}>
          {vehicle.location ? (
            <View style={styles.locationChip}>
              <Ionicons name="location-outline" size={11} color={Colors.textSecondary} />
              <Text style={styles.locationText} numberOfLines={1}>
                {vehicle.location}
              </Text>
            </View>
          ) : null}
          {subtitle && subtitle !== vehicle.location ? (
            <Text style={styles.subtitleText} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {/* Damage chip */}
        {vehicle.damage ? (
          <View style={styles.damageRow}>
            <Ionicons name="warning-outline" size={11} color={Colors.warningDark} />
            <Text style={styles.damageText} numberOfLines={1}>
              {vehicle.damage}
            </Text>
          </View>
        ) : null}

        {/* Footer row: status + value */}
        <View style={styles.footerRow}>
          <StatusBadge status={vehicle.status} />
          {vehicle.estimatedValue != null ? (
            <View style={styles.valuePill}>
              <Text style={styles.valuePillText}>{formatValue(vehicle.estimatedValue)}</Text>
            </View>
          ) : null}
        </View>

        {/* Place Bid CTA */}
        {onPlaceBid && ['watching', 'bidding'].includes(vehicle.status) ? (
          <TouchableOpacity
            style={styles.bidBtn}
            onPress={() => onPlaceBid(vehicle)}
            activeOpacity={0.82}
          >
            <Ionicons name="flash" size={14} color={Colors.background} />
            <Text style={styles.bidBtnText}>Place Bid</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

// Named default export for screen imports using default import syntax
export default VehicleCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  imageWrap: {
    position: 'relative',
    height: 210,
  },
  image: {},
  imgBadge: {
    position: 'absolute',
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  imgBadgeLeft: {
    left: 10,
  },
  imgBadgeRight: {
    right: 10,
  },
  imgBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.white,
  },
  watchBadge: {
    backgroundColor: Colors.highlightSoft,
  },
  photoBadge: {
    backgroundColor: Colors.overlay,
  },
  imageFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 10,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  auctionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.overlay,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  auctionChipUrgent: {
    backgroundColor: Colors.highlightSoft,
  },
  auctionChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.white,
  },
  auctionChipTextUrgent: {
    color: Colors.slate,
  },
  body: {
    padding: Spacing.cardPadding,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  lotNumber: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
    letterSpacing: 0.3,
  },
  platform: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.highlightSoft,
    letterSpacing: 0.8,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  vehicleName: {
    ...Typography.h4,
    color: Colors.slate,
  },
  vehicleNamePlaceholder: {
    fontSize: 15,
    color: Colors.textMuted,
    fontStyle: 'italic',
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  locationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  locationText: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  subtitleText: {
    fontSize: 12,
    color: Colors.textMuted,
    flex: 1,
  },
  damageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  damageText: {
    ...Typography.bodySm,
    color: Colors.warningDark,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  valuePill: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  valuePillText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  bidBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.gold,
    borderRadius: Spacing.cardRadiusSm,
    paddingVertical: 14,
    marginTop: 2,
  },
  bidBtnText: {
    ...Typography.h5,
    color: Colors.textInverse,
  },
});
