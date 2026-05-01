import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import EmptyState from '@/components/EmptyState';
import { InlineLoader } from '@/components/LoadingState';
import LotCompareSheet from '@/components/LotCompareSheet';
import { ScreenListSkeleton } from '@/components/LoadingSkeletons';
import MobileHeader from '@/components/MobileHeader';
import VehicleCard from '@/components/VehicleCard';
import { useGetOne, useMutation } from '@/hooks/useApi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

type WatchlistItem = {
  id: string;
  vehicleId: string;
  notes?: string | null;
  vehicle: Parameters<typeof VehicleCard>[0]['vehicle'];
};

export default function WatchlistScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';
  // Customers own their watchlist; brokers/dealers use the broker workspace endpoint
  const watchlistEndpoint = isCustomer ? '/broker-workspace/watchlist' : '/broker-workspace/watchlist';
  const { data, refreshing, initialLoading, error, refresh, lastUpdatedAt } = useGetOne<WatchlistItem[]>(watchlistEndpoint);
  const removeWatchlist = useMutation<{ removed: true }, void>('delete', watchlistEndpoint);
  const [pendingRemovalId, setPendingRemovalId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareVisible, setCompareVisible] = useState(false);

  const watchlistedIds = useMemo(() => new Set((data ?? []).map((item) => item.vehicleId)), [data]);
  const compareVehicles = useMemo(
    () =>
      compareIds
        .map((id) => (data ?? []).find((item) => item.vehicleId === id)?.vehicle)
        .filter((vehicle): vehicle is WatchlistItem['vehicle'] => Boolean(vehicle))
        .map((vehicle) => ({
          ...vehicle,
          year: vehicle.year ?? null,
          make: vehicle.make ?? null,
          model: vehicle.model ?? null,
          estimatedValue: vehicle.estimatedValue ?? null,
        })),
    [compareIds, data],
  );

  useEffect(() => {
    if (compareIds.length < 2 && compareVisible) {
      setCompareVisible(false);
    }
  }, [compareIds.length, compareVisible]);

  const refreshLabel = useMemo(() => {
    if (refreshing) {
      return isCustomer ? 'Refreshing your watchlist…' : 'Refreshing watchlist…';
    }

    if (!lastUpdatedAt) {
      return isCustomer ? 'My watchlist' : 'Pinned lots';
    }

    return `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [isCustomer, lastUpdatedAt, refreshing]);

  const confirmRemove = useCallback(
    (item: WatchlistItem) => {
      Alert.alert(
        'Remove from watchlist',
        `Stop tracking lot ${item.vehicle.lotNumber}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              setPendingRemovalId(item.vehicleId);
              try {
                await removeWatchlist.mutate(undefined as never, item.vehicleId);
                setCompareIds((current) => current.filter((id) => id !== item.vehicleId));
                await refresh();
              } finally {
                setPendingRemovalId(null);
              }
            },
          },
        ],
      );
    },
    [refresh, removeWatchlist],
  );

  const renderItem = useCallback(
    ({ item }: { item: WatchlistItem }) => {
      const inCompare = compareIds.includes(item.vehicleId);

      return (
        <View style={styles.cardWrap}>
          <VehicleCard vehicle={item.vehicle} onPress={() => router.push(`/lot/${item.vehicle.id}`)} watchlisted />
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
                      isCustomer ? 'Deselect one vehicle before adding another.' : 'Remove one watched lot before adding another to compare.',
                    );
                    return current;
                  }

                  return [...current, item.vehicleId];
                });
              }}
            >
              <Ionicons
                name={isCustomer
                  ? (inCompare ? 'checkmark-circle' : 'checkmark-circle-outline')
                  : (inCompare ? 'git-compare' : 'git-compare-outline')}
                size={14}
                color={inCompare ? Colors.textInverse : Colors.highlightSoft}
              />
              <Text style={[styles.compareText, inCompare && styles.compareTextActive]}>
                {isCustomer ? (inCompare ? 'Selected' : 'Select') : (inCompare ? 'In Compare' : 'Compare')}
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
    [compareIds, confirmRemove, pendingRemovalId, router],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        backLabel="Home"
        onBackPress={() => router.back()}
        title={isCustomer ? 'My Watchlist' : 'Watchlist'}
        subtitle={isCustomer ? 'Vehicles you are tracking across your assigned accounts.' : 'Broker-priority lots you want to keep near the top.'}
        statusText={refreshLabel}
      />

      {compareIds.length > 0 ? (
        <View style={styles.compareTray}>
          <View style={styles.compareTrayCopy}>
            <Text style={styles.compareTrayEyebrow}>{isCustomer ? 'Bid request shortlist' : 'Compare shortlist'}</Text>
            <Text style={styles.compareTrayTitle}>{compareIds.length} {isCustomer ? 'vehicle' : 'watched lot'}{compareIds.length === 1 ? '' : 's'} {isCustomer ? 'selected' : 'queued'}</Text>
            <Text style={styles.compareTrayMeta}>{isCustomer ? 'Open each lot to review or request a bid.' : 'Open side-by-side signals before you leave the watchlist.'}</Text>
          </View>
          <View style={styles.compareTrayActions}>
            <TouchableOpacity style={styles.compareTrayClearButton} onPress={() => setCompareIds([])}>
              <Text style={styles.compareTrayClearText}>Clear</Text>
            </TouchableOpacity>
            {isCustomer ? (
              <TouchableOpacity
                style={styles.compareTrayOpenButton}
                onPress={() => {
                  const firstId = compareIds[0];
                  const vehicle = (data ?? []).find((item) => item.vehicleId === firstId)?.vehicle;
                  setCompareIds([]);
                  if (vehicle) router.push(`/lot/${vehicle.id}`);
                }}
              >
                <Text style={styles.compareTrayOpenText}>Open Lot</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.compareTrayOpenButton, compareIds.length < 2 && styles.compareTrayOpenButtonDisabled]}
                onPress={() => {
                  if (compareIds.length < 2) {
                    Alert.alert('Select at least 2 lots', 'Add another watched lot before opening compare.');
                    return;
                  }

                  setCompareVisible(true);
                }}
              >
                <Text style={styles.compareTrayOpenText}>Compare</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      ) : null}

      {initialLoading ? (
        <ScreenListSkeleton variant="vehicle" count={4} />
      ) : error ? (
        <EmptyState icon="alert-circle-outline" message="Failed to load your watchlist." subtitle="Pull to retry once the backend is reachable again." onRetry={refresh} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { void refresh(); }} tintColor={Colors.highlightSoft} />}
          ListEmptyComponent={<EmptyState icon="heart-outline" message="No watchlist lots yet." subtitle="Save lots from the detail screen to keep a calm shortlist here." />}
        />
      )}

      <LotCompareSheet
        visible={compareVisible}
        title="Compare Watchlist Lots"
        subtitle="Use your saved shortlist to compare live sale signals before opening the lot."
        vehicles={compareVehicles}
        watchlistedIds={watchlistedIds}
        onClose={() => setCompareVisible(false)}
        onRemove={(vehicleId) => setCompareIds((current) => current.filter((id) => id !== vehicleId))}
        onOpenLot={(vehicleId) => {
          setCompareVisible(false);
          router.push(`/lot/${vehicleId}?source=watchlist`);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: 16, marginBottom: 14, gap: 8 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: Colors.highlightSoft, fontSize: 13, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  statusText: { fontSize: 12, color: Colors.highlightSoft, fontWeight: '600' },
  loader: { marginTop: 80 },
  list: { paddingHorizontal: 16, paddingBottom: 100, gap: 12 },
  cardWrap: { gap: 8 },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  compareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  compareButtonActive: {
    backgroundColor: Colors.textPrimary,
    borderColor: Colors.textPrimary,
  },
  compareText: {
    color: Colors.highlightSoft,
    fontSize: 12,
    fontWeight: '700',
  },
  compareTextActive: {
    color: Colors.textInverse,
  },
  removeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    minHeight: 36,
  },
  removeText: { color: Colors.danger, fontSize: 12, fontWeight: '700' },
  compareTray: {
    marginHorizontal: 16,
    marginBottom: 14,
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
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
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '700',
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
    borderRadius: 12,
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
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: Colors.textPrimary,
  },
  compareTrayOpenButtonDisabled: {
    opacity: 0.45,
  },
  compareTrayOpenText: {
    fontSize: 12,
    color: Colors.textInverse,
    fontWeight: '700',
  },
});
