import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/colors';
import ProgressiveImage from './ProgressiveImage';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export interface PurchaseCardItem {
  id: string;
  vehicleId: string;
  finalPrice: number | string;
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

const formatStatusLabel = (value?: string) => (value ? value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : 'Recorded');

export const PurchaseCard = ({ purchase, onPress }: Props) => {
  const dateStr = purchase.purchaseDate ?? purchase.createdAt;
  const fees =
    purchase.fees ??
    ((Number(purchase.auctionFee ?? 0) +
      Number(purchase.transportCost ?? 0) +
      Number(purchase.customsDuty ?? 0) +
      Number(purchase.otherFees ?? 0)));
  const vehicleName = [purchase.vehicle?.year, purchase.vehicle?.make, purchase.vehicle?.model].filter(Boolean).join(' ');

  return (
    <TouchableOpacity style={styles.card} activeOpacity={onPress ? 0.78 : 1} onPress={onPress}>
      <ProgressiveImage uri={purchase.vehicle?.imageUrl} style={styles.imageWrap} imageStyle={styles.image} placeholderLabel="No sale photo" />

      <View style={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.titleWrap}>
            <Text style={styles.vehicleName} numberOfLines={2}>{vehicleName || `Relist#${purchase.id.slice(0, 8)}`}</Text>
            {dateStr ? (
              <Text style={styles.date}>
                Invoice Date: {new Date(dateStr).toLocaleDateString('en-US', {
                  month: '2-digit', day: '2-digit', year: 'numeric',
                })}
              </Text>
            ) : null}
            <Text style={styles.invoiceId}>{purchase.vehicle?.lotNumber ? `Lot#: ${purchase.vehicle.lotNumber}` : `Invoice#: ${purchase.id.slice(0, 8)}`}</Text>
          </View>
          <View style={styles.amountBlock}>
            <Text style={styles.totalValue}>{usd.format(Number(purchase.totalCost))}</Text>
            <TouchableOpacity style={styles.chevronButton}>
              <Ionicons name="chevron-down" size={14} color={Colors.white} />
            </TouchableOpacity>
          </View>
        </View>
        {Number(fees) > 0 ? (
          <View style={styles.deliveryChip}>
            <Ionicons name="car-outline" size={12} color={Colors.brandBlue} />
            <Text style={styles.deliveryText}>Order Delivery</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

export default PurchaseCard;

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.cardPressed,
    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    flexDirection: 'row',
    gap: 10,
  },
  image: {
    borderRadius: 0,
  },
  imageWrap: {
    width: 96,
    height: 74,
    borderRadius: 0,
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
    gap: 3,
  },
  invoiceId: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.brandBlueLight,
  },
  date: {
    fontSize: 12,
    color: Colors.white,
  },
  amountBlock: {
    alignItems: 'flex-end',
    gap: 6,
  },
  chevronButton: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: Colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  totalValue: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.brandBlueLight,
  },
  vehicleName: {
    fontSize: 15,
    color: Colors.white,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  deliveryChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primaryLight,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  deliveryText: {
    fontSize: 12,
    color: Colors.brandBlue,
    fontWeight: '500',
  },
});
