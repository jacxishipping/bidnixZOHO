import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import EmptyState from '@/components/EmptyState';
import { InlineLoader } from '@/components/LoadingState';
import LotCompareSheet from '@/components/LotCompareSheet';
import { ScreenListSkeleton } from '@/components/LoadingSkeletons';
import MobileHeader from '@/components/MobileHeader';
import ProgressiveImage from '@/components/ProgressiveImage';
import VehicleCard from '@/components/VehicleCard';
import { useGetOne, useMutation } from '@/hooks/useApi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/auth-store';
import { del } from '@/lib/api';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

type WatchlistItem = {
  id: string;
  vehicleId: string;
  notes?: string | null;
  vehicle: Parameters<typeof VehicleCard>[0]['vehicle'];
};

type LotWatchlistItem = {
  id: string;
  userId: string;
  platform: 'copart' | 'iaai';
  lotNumber: string;
  sourceUrl: string | null;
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
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  createdAt: string;
  updatedAt: string;
};

export default function WatchlistScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';

  const [activeTab, setActiveTab] = useState<'copart' | 'inventory'>(
    isCustomer ? 'inventory' : 'copart',
  );

  const watchlistEndpoint = '/broker-workspace/watchlist';

  const {
    data: inventoryData,
    refreshing: refreshingInventory,
    initialLoading: loadingInventory,
    error: errorInventory,
    refresh: refreshInventory,
    lastUpdatedAt: lastUpdatedAtInventory,
  } = useGetOne<WatchlistItem[]>(watchlistEndpoint);

  const {
    data: copartData,
    refreshing: refreshingCopart,
    initialLoading: loadingCopart,
    error: errorCopart,
    refresh: refreshCopart,
    lastUpdatedAt: lastUpdatedAtCopart,
  } = useGetOne<LotWatchlistItem[]>(isCustomer ? null : '/vehicles/watchlist');

  useEffect(() => {
    if (isCustomer) {
      setActiveTab('inventory');
    }
  }, [isCustomer]);

  const mappedCopartList = useMemo<WatchlistItem[]>(() => {
    return (copartData ?? []).map((item) => ({
      id: item.id,
      vehicleId: item.lotNumber,
      notes: null,
      vehicle: {
        id: item.id,
        lotNumber: item.lotNumber,
        platform: item.platform,
        status: 'watching',
        year: item.year,
        make: item.make,
        model: item.model,
        estimatedValue: item.estimatedValue,
        imageUrl: item.imageUrl,
        imageUrls: item.imageUrls,
        location: item.location,
        saleTitle: item.saleTitle,
        auctionDate: item.auctionDate,
        sellerHighlights: item.sellerHighlights,
        damage: item.damage,
        odometer: item.odometer,
      },
    }));
  }, [copartData]);

  const inventoryList = useMemo(() => inventoryData ?? [], [inventoryData]);

  const listData = useMemo(
    () => (activeTab === 'copart' ? mappedCopartList : inventoryList),
    [activeTab, inventoryList, mappedCopartList],
  );
  const initialLoading = activeTab === 'copart' ? loadingCopart : loadingInventory;
  const refreshing = activeTab === 'copart' ? refreshingCopart : refreshingInventory;
  const error = activeTab === 'copart' ? errorCopart : errorInventory;
  const lastUpdatedAt = activeTab === 'copart' ? lastUpdatedAtCopart : lastUpdatedAtInventory;

  const refreshActiveTab = useCallback(async () => {
    if (activeTab === 'copart') {
      await refreshCopart();
    } else {
      await refreshInventory();
    }
  }, [activeTab, refreshCopart, refreshInventory]);

  const removeWatchlist = useMutation<{ removed: true }, void>('delete', watchlistEndpoint);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareVisible, setCompareVisible] = useState(false);

  const watchlistedIds = useMemo(() => new Set(listData.map((item) => item.vehicleId)), [listData]);
  const compareVehicles = useMemo(
    () =>
      compareIds
        .map((id) => listData.find((item) => item.vehicleId === id)?.vehicle)
        .filter((vehicle): vehicle is WatchlistItem['vehicle'] => Boolean(vehicle))
        .map((vehicle) => ({
          ...vehicle,
          year: vehicle.year ?? null,
          make: vehicle.make ?? null,
          model: vehicle.model ?? null,
          estimatedValue: vehicle.estimatedValue ?? null,
        })),
    [compareIds, listData],
  );

  useEffect(() => {
    if (compareIds.length < 2 && compareVisible) {
      setCompareVisible(false);
    }
  }, [compareIds.length, compareVisible]);

  const refreshLabel = useMemo(() => {
    if (refreshing) {
      return 'Refreshing watchlist…';
    }

    if (!lastUpdatedAt) {
      return activeTab === 'copart'
        ? 'Copart Watchlist'
        : isCustomer
          ? 'My watchlist'
          : 'Pinned lots';
    }

    return `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [activeTab, isCustomer, lastUpdatedAt, refreshing]);

  const confirmRemove = useCallback(
    (item: WatchlistItem) => {
      Alert.alert('Remove from watchlist', `Stop tracking lot ${item.vehicle.lotNumber}?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setPendingRemovalId(item.vehicleId);
            try {
              if (activeTab === 'copart') {
                await del(`/vehicles/watchlist/${item.vehicle.lotNumber}?platform=copart`);
                await refreshCopart();
              } else {
                await removeWatchlist.mutate(undefined as never, item.vehicleId);
                await refreshInventory();
              }
              setCompareIds((current) => current.filter((id) => id !== item.vehicleId));
            } catch (err: any) {
              Alert.alert('Error', err?.message ?? 'Failed to remove lot from watchlist.');
            } finally {
              setPendingRemovalId(null);
            }
          },
        },
      ]);
    },
    [activeTab, refreshCopart, refreshInventory, removeWatchlist],
  );

  const renderItem = useCallback(
    ({ item }: { item: WatchlistItem }) => {
      const inCompare = compareIds.includes(item.vehicleId);
      const vehicleName =
        item.vehicle.saleTitle ||
        [item.vehicle.year, item.vehicle.make, item.vehicle.model].filter(Boolean).join(' ') ||
        `Lot ${item.vehicle.lotNumber}`;

      return (
        <View style={styles.cardWrap}>
          <TouchableOpacity
            style={styles.listItem}
            activeOpacity={0.7}
            onPress={() =>
              router.push(
                `/lot/${activeTab === 'inventory' ? item.vehicle.id : item.vehicle.lotNumber}`,
              )
            }
          >
            <ProgressiveImage
              uri={item.vehicle.imageUrl}
              style={styles.listImage}
              placeholderLabel="No photo"
            />

            <View style={styles.listContent}>
              <View style={styles.listTopRow}>
                <Text style={styles.listVehicleName} numberOfLines={1}>
                  {vehicleName}
                </Text>
              </View>

              <View style={styles.listMetaRow}>
                <Text style={styles.listLotNumber}>Lot {item.vehicle.lotNumber ?? 'Unknown'}</Text>
                <Text style={styles.listLocation} numberOfLines={1}>
                  {item.vehicle.location || 'Unknown Yard'}
                </Text>
              </View>

              <View style={styles.listSpecsRow}>
                {item.vehicle.odometer ? (
                  <View style={styles.listSpecBadge}>
                    <Ionicons name="speedometer-outline" size={11} color={Colors.textSecondary} />
                    <Text style={styles.listSpecText} numberOfLines={1}>
                      {item.vehicle.odometer}
                    </Text>
                  </View>
                ) : null}

                {item.vehicle.damage ? (
                  <View style={[styles.listSpecBadge, styles.listDamageBadge]}>
                    <Ionicons name="alert-circle-outline" size={11} color={Colors.danger} />
                    <Text style={[styles.listSpecText, styles.listDamageText]} numberOfLines={1}>
                      {item.vehicle.damage}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.listFooterRow}>
                <Text style={styles.listPrice}>
                  {item.vehicle.estimatedValue
                    ? usd.format(item.vehicle.estimatedValue)
                    : 'Value Pending'}
                </Text>

                <Text style={styles.platformBadge}>
                  {(item.vehicle.platform ?? 'copart').toUpperCase()}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.compareButton, inCompare && styles.compareButtonActive]}
              onPress={() => {
                setCompareIds((current) => {
                  if (current.includes(item.vehicleId)) {
                    return current.filter((id) => id !== item.vehicleId);
                  }

                  if (current.length >= 3) {
                    Alert.alert(
                      isCustomer ? 'Select up to 3 vehicles' : 'Compare up to 3 lots',
                      isCustomer
                        ? 'Deselect one vehicle before adding another.'
                        : 'Remove one watched lot before adding another to compare.',
                    );
                    return current;
                  }

                  return [...current, item.vehicleId];
                });
              }}
            >
              <Ionicons
                name={
                  isCustomer
                    ? inCompare
                      ? 'checkmark-circle'
                      : 'checkmark-circle-outline'
                    : inCompare
                      ? 'git-compare'
                      : 'git-compare-outline'
                }
                size={14}
                color={inCompare ? Colors.textInverse : Colors.highlightSoft}
              />
              <Text style={[styles.compareText, inCompare && styles.compareTextActive]}>
                {isCustomer
                  ? inCompare
                    ? 'Selected'
                    : 'Select'
                  : inCompare
                    ? 'In Compare'
                    : 'Compare'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.removeButton} onPress={() => confirmRemove(item)}>
              {pendingRemovalId === item.vehicleId ? (
                <InlineLoader label="Removing" tone="danger" />
              ) : (
                <>
                  <Ionicons name="heart-dislike-outline" size={14} color={Colors.danger} />
                  <Text style={styles.removeText}>Remove</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      );
    },
    [activeTab, compareIds, confirmRemove, isCustomer, pendingRemovalId, router],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        title={isCustomer ? 'My Watchlist' : 'Watchlist'}
        subtitle={
          isCustomer
            ? 'Vehicles assigned to your account for review, bidding, and purchase follow-up.'
            : 'Global saved lots and assigned inventory across your workspace.'
        }
        statusText={refreshLabel}
      />

      <View style={styles.tabContainer}>
        {!isCustomer ? (
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'copart' && styles.tabButtonActive]}
            onPress={() => {
              setActiveTab('copart');
              setCompareIds([]);
            }}
          >
            <Ionicons
              name="search"
              size={16}
              color={activeTab === 'copart' ? Colors.gold : Colors.textSecondary}
            />
            <Text
              style={[styles.tabButtonText, activeTab === 'copart' && styles.tabButtonTextActive]}
            >
              Copart Search
            </Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'inventory' && styles.tabButtonActive]}
          onPress={() => {
            setActiveTab('inventory');
            setCompareIds([]);
          }}
        >
          <Ionicons
            name="car"
            size={16}
            color={activeTab === 'inventory' ? Colors.gold : Colors.textSecondary}
          />
          <Text
            style={[styles.tabButtonText, activeTab === 'inventory' && styles.tabButtonTextActive]}
          >
            {isCustomer ? 'My Vehicles' : 'Assigned Inventory'}
          </Text>
        </TouchableOpacity>
      </View>

      {compareIds.length > 0 ? (
        <View style={styles.compareTray}>
          <View style={styles.compareTrayCopy}>
            <Text style={styles.compareTrayEyebrow}>
              {isCustomer ? 'Review queue' : 'Compare shortlist'}
            </Text>
            <Text style={styles.compareTrayTitle}>
              {compareIds.length} {isCustomer ? 'vehicle' : 'watched lot'}
              {compareIds.length === 1 ? '' : 's'} {isCustomer ? 'selected' : 'queued'}
            </Text>
            <Text style={styles.compareTrayMeta}>
              {isCustomer
                ? 'Open each lot to review or request a bid.'
                : 'Open side-by-side signals before you leave the watchlist.'}
            </Text>
          </View>
          <View style={styles.compareTrayActions}>
            <TouchableOpacity
              style={styles.compareTrayClearButton}
              onPress={() => setCompareIds([])}
            >
              <Text style={styles.compareTrayClearText}>Clear</Text>
            </TouchableOpacity>

            {isCustomer ? (
              <TouchableOpacity
                style={styles.compareTrayOpenButton}
                onPress={() => {
                  const firstId = compareIds[0];
                  const vehicle = listData.find((item) => item.vehicleId === firstId)?.vehicle;
                  setCompareIds([]);
                  if (vehicle && activeTab === 'inventory') {
                    router.push(`/lot/${vehicle.id}`);
                  } else {
                    Alert.alert(
                      'Details Unavailable',
                      'Online Copart lot details cannot be opened as local inventory. View inside browser or Web Dashboard.',
                    );
                  }
                }}
              >
                <Text style={styles.compareTrayOpenText}>Open Lot</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.compareTrayOpenButton,
                  compareIds.length < 2 && styles.compareTrayOpenButtonDisabled,
                ]}
                onPress={() => {
                  if (compareIds.length < 2) {
                    Alert.alert(
                      'Select at least 2 lots',
                      'Add another watched lot before opening compare.',
                    );
                    return;
                  }
                  setCompareVisible(true);
                }}
              >
                <Text style={styles.compareTrayOpenText}>Open Compare</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : null}

      {initialLoading ? (
        <ScreenListSkeleton variant="vehicle" count={4} />
      ) : error ? (
        <EmptyState
          icon="alert-circle-outline"
          message="Failed to load your watchlist."
          subtitle="Pull to retry once the backend is reachable again."
          onRetry={refreshActiveTab}
        />
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refreshActiveTab}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="heart-outline"
              message={
                activeTab === 'copart'
                  ? 'No Copart saved lots yet.'
                  : isCustomer
                    ? 'No assigned vehicles yet.'
                    : 'No inventory watchlist lots yet.'
              }
              subtitle={
                activeTab === 'copart'
                  ? 'Search global Copart inventory and hit the Heart icon to add items.'
                  : isCustomer
                    ? 'Vehicles assigned to your account will appear here when they are ready for review.'
                    : 'Save inventory lots from details screen to build your shortlist.'
              }
            />
          }
        />
      )}

      <LotCompareSheet
        visible={compareVisible}
        title="Compare Watchlist Lots"
        subtitle="Use your saved shortlist to compare live sale signals before opening the lot."
        vehicles={compareVehicles}
        watchlistedIds={watchlistedIds}
        onClose={() => setCompareVisible(false)}
        onRemove={(vehicleId) =>
          setCompareIds((current) => current.filter((id) => id !== vehicleId))
        }
        onOpenLot={(vehicleId) => {
          setCompareVisible(false);
          if (activeTab === 'inventory') {
            router.push(`/lot/${vehicleId}?source=watchlist`);
          } else {
            Alert.alert(
              'Details Unavailable',
              'Online Copart lot details cannot be opened as local inventory. View inside browser or Web Dashboard.',
            );
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Spacing.cardRadiusSm,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 6,
  },
  tabButtonActive: {
    backgroundColor: Colors.card,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabButtonText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  tabButtonTextActive: {
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  header: { paddingHorizontal: 16, marginBottom: 14, gap: 8 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: Colors.highlightSoft, fontSize: 13, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '700', color: Colors.slate, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  statusText: { fontSize: 12, color: Colors.highlightSoft, fontWeight: '600' },
  loader: { marginTop: 80 },
  list: { paddingHorizontal: 16, paddingBottom: 100, gap: 14 },
  cardWrap: { gap: 8 },
  listItem: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: 12,
    height: 136,
    gap: 12,
    alignItems: 'center',
    ...Shadows.sm,
  },
  listImage: {
    width: 108,
    height: '100%',
    borderRadius: 8,
    backgroundColor: Colors.surfaceRaised,
    resizeMode: 'cover',
  },
  listContent: {
    flex: 1,
    height: '100%',
    justifyContent: 'space-between',
  },
  listTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  listVehicleName: {
    ...Typography.h5,
    color: Colors.slate,
    flex: 1,
  },
  listMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listLotNumber: {
    ...Typography.labelSm,
    color: Colors.textSecondary,
  },
  listLocation: {
    ...Typography.labelSm,
    color: Colors.textMuted,
    flex: 1,
  },
  listSpecsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  listSpecBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    maxWidth: '48%',
  },
  listDamageBadge: {
    borderColor: 'rgba(239, 68, 68, 0.1)',
    backgroundColor: 'rgba(239, 68, 68, 0.04)',
  },
  listSpecText: {
    fontSize: 10,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  listDamageText: {
    color: Colors.danger,
    fontWeight: '600',
  },
  listFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  listPrice: {
    ...Typography.h4,
    fontSize: 15,
    fontWeight: '800',
    color: Colors.highlightSoft,
  },
  platformBadge: {
    fontSize: 9,
    fontWeight: '700',
    color: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  compareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    minHeight: Spacing.btnHSm,
  },
  compareButtonActive: {
    backgroundColor: Colors.gold,
    borderColor: Colors.textPrimary,
  },
  compareText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  compareTextActive: {
    color: Colors.textInverse,
  },
  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    minHeight: Spacing.btnHSm,
  },
  removeText: { ...Typography.label, color: Colors.danger },
  compareTray: {
    marginHorizontal: 16,
    marginBottom: 14,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    ...Shadows.md,
  },
  compareTrayCopy: {
    gap: 4,
  },
  compareTrayEyebrow: {
    fontSize: 11,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  compareTrayTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  compareTrayMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  compareTrayActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  compareTrayClearButton: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
  },
  compareTrayClearText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '700',
  },
  compareTrayOpenButton: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.gold,
  },
  compareTrayOpenButtonDisabled: {
    opacity: 0.45,
  },
  compareTrayOpenText: {
    ...Typography.label,
    color: Colors.textInverse,
  },
});
