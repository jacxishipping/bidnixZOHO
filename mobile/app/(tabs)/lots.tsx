import { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Link, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import MobileHeader from '@/components/MobileHeader';
import ProgressiveImage from '@/components/ProgressiveImage';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type InventoryVehicle = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  location: string | null;
  status: string;
  platform: 'copart' | 'iaai';
  auctionDate: string | null;
  estimatedValue: number | null;
  imageUrl?: string | null;
  createdAt: string;
};

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function getInventoryCopy(role: string | undefined) {
  if (role === 'customer') {
    return {
      title: 'My Vehicles',
      subtitle:
        'Review the vehicles and inventory records currently visible to your customer workspace.',
      statusFallback: 'Visible vehicles',
      emptyMessage: 'No vehicles are visible right now.',
      emptySubtitle:
        'Your assigned vehicles will appear here once they are available to your account.',
    };
  }

  if (role === 'dealer') {
    return {
      title: 'Purchased Inventory',
      subtitle: 'Review the purchased and won vehicles visible to your dealer workspace.',
      statusFallback: 'Purchased inventory',
      emptyMessage: 'No purchased inventory found.',
      emptySubtitle: 'Won and purchased vehicles will appear here once they are recorded.',
    };
  }

  return {
    title: 'Purchased Inventory',
    subtitle: 'Track the purchased and won vehicles assigned to your broker workspace.',
    statusFallback: 'Assigned inventory',
    emptyMessage: 'No assigned inventory found.',
    emptySubtitle: 'Purchased and won vehicles assigned to you will appear here.',
  };
}

function formatInventoryStatus(status: string) {
  return status === 'won'
    ? 'Purchased'
    : status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

const InventoryCard = ({ item }: { item: InventoryVehicle }) => {
  const vehicleName =
    [item.year, item.make, item.model].filter(Boolean).join(' ') || `Lot ${item.lotNumber}`;

  return (
    <Link href={`/lot/${item.id}`} asChild>
      <Pressable style={styles.itemContainer}>
        <ProgressiveImage
          uri={item.imageUrl}
          style={styles.itemImage}
          placeholderLabel="No photo"
        />
        <View style={styles.itemDetails}>
          <View style={styles.itemHeader}>
            <Text style={styles.itemName} numberOfLines={1}>
              {vehicleName}
            </Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{formatInventoryStatus(item.status)}</Text>
            </View>
          </View>
          <Text style={styles.itemMeta} numberOfLines={1}>
            Lot {item.lotNumber} · {item.platform.toUpperCase()}
          </Text>
          <Text style={styles.itemMeta} numberOfLines={1}>
            {item.location || 'Location pending'}
          </Text>
          <View style={styles.itemFooter}>
            <Text style={styles.itemValue}>
              {item.estimatedValue != null ? usd.format(item.estimatedValue) : 'Value pending'}
            </Text>
            <Text style={styles.itemDate}>
              {item.auctionDate
                ? new Date(item.auctionDate).toLocaleDateString('en-US')
                : new Date(item.createdAt).toLocaleDateString('en-US')}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
};

export default function LotsScreen() {
  const insets = useSafeAreaInsets();
  const userRole = useAuthStore((state) => state.user?.role);
  const params = useLocalSearchParams<{ search?: string }>();
  const initialSearch = typeof params.search === 'string' ? params.search : '';
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copy = useMemo(() => getInventoryCopy(userRole), [userRole]);

  useEffect(() => {
    setSearchInput(initialSearch);
    setDebouncedSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
    };
  }, [searchInput]);

  const { data, initialLoading, refreshing, error, refresh, lastUpdatedAt } =
    useGet<InventoryVehicle>('/vehicles', {
      pageSize: 40,
      params: {
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      },
    });

  const vehicles = data?.data ?? [];
  const purchasedCount = vehicles.filter((vehicle) => vehicle.status === 'won').length;
  const valuedCount = vehicles.filter((vehicle) => vehicle.estimatedValue != null).length;
  const totalEstimatedValue = vehicles.reduce(
    (sum, vehicle) => sum + Number(vehicle.estimatedValue ?? 0),
    0,
  );

  const statusText = refreshing
    ? 'Refreshing inventory...'
    : lastUpdatedAt
      ? `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : copy.statusFallback;

  if (initialLoading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <MobileHeader title={copy.title} subtitle={copy.subtitle} statusText={statusText} />
        <View style={styles.centerContainer}>
          <View style={styles.feedbackCard}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
            <Text style={styles.feedbackTitle}>Loading inventory</Text>
            <Text style={styles.feedbackText}>
              Pulling the latest vehicle records for this mobile workspace.
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <MobileHeader title={copy.title} subtitle={copy.subtitle} statusText={statusText} />
        <View style={styles.centerContainer}>
          <EmptyState
            icon="alert-circle-outline"
            message="Failed to load inventory."
            subtitle={error}
          />
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              void refresh();
            }}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <MobileHeader title={copy.title} subtitle={copy.subtitle} statusText={statusText} />

      <View style={styles.listHeader}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search lot, VIN, make, model, or location"
            placeholderTextColor={Colors.textMuted}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
        </View>

        <View style={styles.summaryRow}>
          <SummaryCard label="Visible" value={String(data?.total ?? vehicles.length)} />
          <SummaryCard label="Won" value={String(purchasedCount)} />
          <SummaryCard
            label="Valued"
            value={valuedCount > 0 ? usd.format(totalEstimatedValue) : '—'}
          />
        </View>
      </View>

      <FlatList
        data={vehicles}
        renderItem={({ item }) => <InventoryCard item={item} />}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        onRefresh={() => {
          void refresh();
        }}
        refreshing={refreshing}
        ListEmptyComponent={
          <EmptyState
            icon="car-outline"
            message={copy.emptyMessage}
            subtitle={debouncedSearch ? 'Try a different search term.' : copy.emptySubtitle}
          />
        }
      />
    </View>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryCard}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 14,
    backgroundColor: Colors.background,
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 110,
    gap: 14,
  },
  listHeader: {
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    height: Spacing.inputH,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.slate,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
    ...Shadows.sm,
  },
  summaryLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  summaryValue: {
    ...Typography.h3,
    fontSize: 20,
    color: Colors.slate,
  },
  itemContainer: {
    flexDirection: 'row',
    padding: Spacing.cardPadding,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
    gap: 10,
  },
  itemImage: {
    width: 96,
    height: 96,
    borderRadius: 10,
    backgroundColor: Colors.surfaceRaised,
  },
  itemDetails: {
    flex: 1,
    justifyContent: 'center',
    gap: 6,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  itemName: {
    ...Typography.h4,
    flex: 1,
    color: Colors.slate,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statusPillText: {
    ...Typography.labelSm,
    color: Colors.highlightSoft,
  },
  itemMeta: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  itemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  itemValue: {
    ...Typography.h5,
    color: Colors.slate,
  },
  itemDate: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  feedbackTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.slate,
  },
  feedbackText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: Colors.gold,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  retryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});
