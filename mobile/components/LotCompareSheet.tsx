import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import Colors from '@/constants/colors';

export type ComparableLot = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  status: string;
  estimatedValue: number | null;
  location?: string | null;
  auctionDate?: string | null;
  saleTitle?: string | null;
  sellerHighlights?: string[];
  titleCode?: string | null;
  damage?: string | null;
  odometer?: string | null;
};

type Props = {
  visible: boolean;
  title?: string;
  subtitle?: string;
  vehicles: ComparableLot[];
  watchlistedIds: Set<string>;
  onClose: () => void;
  onRemove: (vehicleId: string) => void;
  onOpenLot: (vehicleId: string) => void;
};

const formatStatus = (status: string) =>
  status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());

const formatSaleDate = (value?: string | null) => {
  if (!value) {
    return 'Pending';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return 'Pending';
  }

  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const formatCurrency = (value?: number | null) =>
  value != null ? `$${value.toLocaleString()}` : 'Pending';

export default function LotCompareSheet({
  visible,
  title = 'Compare Lots',
  subtitle = 'Side-by-side key sale signals for the current compare deck.',
  vehicles,
  watchlistedIds,
  onClose,
  onRemove,
  onOpenLot,
}: Props) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>{title}</Text>
              <Text style={styles.modalMeta}>{subtitle}</Text>
            </View>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.compareScrollContent}
          >
            {vehicles.map((vehicle) => {
              const vehicleName = [vehicle.year, vehicle.make, vehicle.model]
                .filter(Boolean)
                .join(' ');
              const compareSignals = [
                { label: 'Status', value: formatStatus(vehicle.status) },
                { label: 'Sale', value: formatSaleDate(vehicle.auctionDate) },
                { label: 'Location', value: vehicle.location ?? 'Pending yard' },
                { label: 'Estimate', value: formatCurrency(vehicle.estimatedValue) },
                { label: 'Title', value: vehicle.titleCode ?? 'Pending' },
                { label: 'Damage', value: vehicle.damage ?? 'Pending' },
                { label: 'Odometer', value: vehicle.odometer ?? 'Pending' },
                {
                  label: 'Watch',
                  value: watchlistedIds.has(vehicle.id) ? 'On watchlist' : 'Not saved',
                },
              ];

              return (
                <View key={vehicle.id} style={styles.compareLotCard}>
                  <View style={styles.compareLotHeader}>
                    <View style={styles.compareLotTitleBlock}>
                      <Text style={styles.compareLotNumber}>Lot {vehicle.lotNumber}</Text>
                      <Text style={styles.compareLotName} numberOfLines={2}>
                        {vehicleName || 'Vehicle pending'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.compareLotRemoveButton}
                      onPress={() => onRemove(vehicle.id)}
                    >
                      <Ionicons name="close" size={14} color={Colors.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.compareLotMeta} numberOfLines={2}>
                    {vehicle.saleTitle ?? vehicle.location ?? 'Sale details pending'}
                  </Text>

                  <View style={styles.compareSignalList}>
                    {compareSignals.map((signal) => (
                      <View key={`${vehicle.id}-${signal.label}`} style={styles.compareSignalRow}>
                        <Text style={styles.compareSignalLabel}>{signal.label}</Text>
                        <Text style={styles.compareSignalValue}>{signal.value}</Text>
                      </View>
                    ))}
                  </View>

                  {vehicle.sellerHighlights?.length ? (
                    <View style={styles.compareHighlightWrap}>
                      {vehicle.sellerHighlights.slice(0, 3).map((highlight) => (
                        <View
                          key={`${vehicle.id}-${highlight}`}
                          style={styles.compareHighlightChip}
                        >
                          <Text style={styles.compareHighlightText}>{highlight}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <TouchableOpacity
                    style={styles.compareLotOpenButton}
                    onPress={() => onOpenLot(vehicle.id)}
                  >
                    <Text style={styles.compareLotOpenText}>Open Lot</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 14,
    maxHeight: '78%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.slate,
  },
  modalMeta: {
    marginTop: 4,
    fontSize: 12,
    color: Colors.textSecondary,
  },
  compareScrollContent: {
    gap: 12,
    paddingRight: 12,
  },
  compareLotCard: {
    width: 260,
    backgroundColor: Colors.background,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 12,
  },
  compareLotHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  compareLotTitleBlock: {
    flex: 1,
    gap: 4,
  },
  compareLotNumber: {
    fontSize: 12,
    color: Colors.slate,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  compareLotName: {
    fontSize: 17,
    color: Colors.slate,
    fontWeight: '700',
  },
  compareLotRemoveButton: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compareLotMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  compareSignalList: {
    gap: 8,
  },
  compareSignalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  compareSignalLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  compareSignalValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    color: Colors.slate,
    fontWeight: '600',
  },
  compareHighlightWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  compareHighlightChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  compareHighlightText: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  compareLotOpenButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 8,
    backgroundColor: Colors.gold,
  },
  compareLotOpenText: {
    fontSize: 13,
    color: Colors.background,
    fontWeight: '700',
  },
});
