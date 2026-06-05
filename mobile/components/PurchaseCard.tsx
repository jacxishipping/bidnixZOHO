import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import ProgressiveImage from './ProgressiveImage';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export interface PurchaseCardItem {
  id: string;
  vehicleId: string;
  finalPrice?: number | string;
  auctionFee?: number | string;
  transportCost?: number | string;
  customsDuty?: number | string | null;
  otherFees?: number | string | null;
  fees?: number | string;
  totalCost: number | string;
  customerId?: string;
  dealerId?: string;
  purchaseDate?: string;
  createdAt?: string;
  currency?: string;
  status?: string;
  vehicle?: {
    id: string;
    lotNumber: string;
    year?: number | null;
    make?: string | null;
    model?: string | null;
    imageUrl?: string | null;
  };
  customer?: {
    id: string;
    customerCode?: string | null;
    user?: {
      name: string;
    };
  };
}

interface Props {
  purchase: PurchaseCardItem;
  onPress?: () => void;
}

export const PurchaseCard = ({ purchase, onPress }: Props) => {
  const dateStr = purchase.purchaseDate ?? purchase.createdAt;
  const fees =
    purchase.fees ??
    Number(purchase.auctionFee ?? 0) +
      Number(purchase.transportCost ?? 0) +
      Number(purchase.customsDuty ?? 0) +
      Number(purchase.otherFees ?? 0);
  const vehicleName = [purchase.vehicle?.year, purchase.vehicle?.make, purchase.vehicle?.model]
    .filter(Boolean)
    .join(' ');

  return (
    <TouchableOpacity style={styles.card} activeOpacity={onPress ? 0.78 : 1} onPress={onPress}>
      <ProgressiveImage
        uri={purchase.vehicle?.imageUrl}
        style={styles.imageWrap}
        imageStyle={styles.image}
        placeholderLabel="No sale photo"
      />

      <View style={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.eyebrow}>Purchase record</Text>
            <Text style={styles.vehicleName} numberOfLines={2}>
              {vehicleName || `Relist#${purchase.id.slice(0, 8)}`}
            </Text>
            {dateStr ? (
              <Text style={styles.date}>
                Invoice Date:{' '}
                {new Date(dateStr).toLocaleDateString('en-US', {
                  month: '2-digit',
                  day: '2-digit',
                  year: 'numeric',
                })}
              </Text>
            ) : null}
            <Text style={styles.invoiceId}>
              {purchase.vehicle?.lotNumber
                ? `Lot#: ${purchase.vehicle.lotNumber}`
                : `Invoice#: ${purchase.id.slice(0, 8)}`}
            </Text>
          </View>
          <View style={styles.amountBlock}>
            <Text style={styles.totalValue}>{usd.format(Number(purchase.totalCost))}</Text>
            {onPress ? (
              <View style={styles.chevronButton}>
                <Ionicons name="chevron-forward" size={14} color={Colors.textPrimary} />
              </View>
            ) : null}
          </View>
        </View>
        {Number(fees) > 0 ? (
          <View style={styles.deliveryChip}>
            <Ionicons name="receipt-outline" size={12} color={Colors.highlightSoft} />
            <Text style={styles.deliveryText}>Fees recorded</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

export default PurchaseCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: 'row',
    gap: 10,
    ...Shadows.md,
  },
  image: {
    borderRadius: 10,
  },
  imageWrap: {
    width: 100,
    height: 80,
    borderRadius: 10,
  },
  content: {
    flex: 1,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: {
    flex: 1,
    gap: 4,
  },
  eyebrow: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  invoiceId: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  date: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  amountBlock: {
    alignItems: 'flex-end',
    gap: 6,
  },
  chevronButton: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalValue: {
    ...Typography.h4,
    color: Colors.slate,
  },
  vehicleName: {
    ...Typography.h5,
    color: Colors.slate,
  },
  deliveryChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.highlightSoftLight,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  deliveryText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
});
