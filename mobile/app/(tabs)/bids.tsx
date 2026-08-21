import { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  Alert,
  TextInput,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGet, useMutation } from '@/hooks/useApi';
import BidCard from '@/components/BidCard';
import MobileHeader from '@/components/MobileHeader';
import EmptyState from '@/components/EmptyState';
import { ScreenListSkeleton } from '@/components/LoadingSkeletons';
// import ReferenceTopBar from '@/components/ReferenceTopBar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useAuthStore } from '@/store/auth-store';

const PAGE_SIZE = 20;

type Bid = {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  vehicleId: string;
  auctionAccountId?: string | null;
  accessGrantId?: string | null;
  enteredByUserId?: string | null;
  brokerId?: string;
  customerId?: string;
  vehicle?: {
    id: string;
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
    imageUrl?: string | null;
    sourceUrl?: string | null;
  };
  customer?: {
    id: string;
    name: string;
  } | null;
  submittedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
};

const STATUS_OPTIONS = ['', 'pending', 'submitted', 'outbid', 'won', 'lost', 'cancelled'];

const STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['submitted', 'cancelled'],
  submitted: ['won', 'lost', 'cancelled'],
  outbid: ['submitted', 'cancelled'],
};

const formatStatus = (status: string) =>
  status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());

export default function BidsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const canManageBidStatuses =
    userRole === 'admin' || userRole === 'dealer' || userRole === 'broker';
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    data,
    refreshing,
    initialLoading,
    error,
    refresh,
    page,
    nextPage,
    prevPage,
    totalPages,
    lastUpdatedAt,
  } = useGet<Bid>('/bids', {
    pageSize: PAGE_SIZE,
    params: {
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
    },
  });

  const updateStatus = useMutation<Bid, { status: string }>('patch', '/bids');

  const copy = useMemo(() => {
    if (userRole === 'customer') {
      return {
        eyebrow: 'My bids',
        title: 'My Bids',
        subtitle: 'Review the bids tied to your assigned vehicle records.',
        refreshFallback: 'Customer bid history',
      };
    }

    if (userRole === 'dealer') {
      return {
        eyebrow: 'Dealer bidding',
        title: 'Bid Management',
        subtitle:
          'Track the bids placed across your dealer inventory and update bid outcomes when needed.',
        refreshFallback: 'Dealer bid board',
      };
    }

    return {
      eyebrow: 'Broker bidding',
      title: 'Bid Management',
      subtitle:
        'Track the bids assigned to your broker workspace and update bid outcomes when needed.',
      refreshFallback: 'Broker bid board',
    };
  }, [userRole]);

  const handleSearchChange = useCallback((text: string) => {
    setSearch(text);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => setDebouncedSearch(text), 350);
  }, []);

  const summary = useMemo(() => {
    const bids = data?.data ?? [];

    return {
      open: bids.filter((bid) => ['pending', 'submitted', 'outbid'].includes(bid.status)).length,
      won: bids.filter((bid) => bid.status === 'won').length,
      outbid: bids.filter((bid) => bid.status === 'outbid').length,
    };
  }, [data]);

  const refreshLabel = useMemo(() => {
    if (refreshing) {
      return 'Refreshing bid board...';
    }

    if (!lastUpdatedAt) {
      return copy.refreshFallback;
    }

    return `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [copy.refreshFallback, lastUpdatedAt, refreshing]);

  const handleStatusChange = useCallback(
    async (bid: Bid, newStatus: string) => {
      Alert.alert('Update Bid Status', `Change status to "${formatStatus(newStatus)}"?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await updateStatus.mutate({ status: newStatus }, `${bid.id}/status`);
              refresh();
            } catch (err: any) {
              Alert.alert('Error', err?.message ?? 'Status update failed');
            }
          },
        },
      ]);
    },
    [updateStatus, refresh],
  );

  const renderItem = useCallback(
    ({ item }: { item: Bid }) => {
      const transitions = STATUS_TRANSITIONS[item.status] ?? [];
      return (
        <View>
          <BidCard
            bid={item}
            onPress={() => router.push(`/bids/${item.id}` as never)}
            showSubmittedByEmail={userRole !== 'customer'}
          />
          {canManageBidStatuses && transitions.length > 0 && (
            <View style={styles.actions}>
              {transitions.map((s) => (
                <TouchableOpacity
                  key={s}
                  style={styles.actionBtn}
                  onPress={() => handleStatusChange(item, s)}
                >
                  <Text style={styles.actionText}>{formatStatus(s)}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
      );
    },
    [canManageBidStatuses, handleStatusChange, router, userRole],
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        subtitle={copy.subtitle}
        statusText={refreshLabel}
      />

      <View style={styles.sortStrip}>
        <Text style={styles.sortStripText}>Sorting - Location - A to Z ↑</Text>
      </View>

      {initialLoading ? (
        <ScreenListSkeleton variant="bid" count={5} />
      ) : error ? (
        <EmptyState
          icon="alert-circle-outline"
          message="Failed to load bids."
          subtitle="Pull to retry once the backend is reachable again."
          onRetry={refresh}
        />
      ) : (
        <FlatList
          data={data?.data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
                  <TextInput
                    style={styles.searchInput}
                    value={search}
                    onChangeText={handleSearchChange}
                    placeholder="Search by lot, customer, or vehicle"
                    placeholderTextColor={Colors.textMuted}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                  />
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{data?.total ?? 0}</Text>
                </View>
              </View>

              <Text style={styles.boardStatus}>{refreshLabel}</Text>

              <View style={styles.summaryRow}>
                <SummaryCard label="Open" value={summary.open} tint={Colors.highlight} />
                <SummaryCard label="Outbid" value={summary.outbid} tint={Colors.warning} />
                <SummaryCard label="Won" value={summary.won} tint={Colors.success} />
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pills}
              >
                {STATUS_OPTIONS.map((s) => (
                  <TouchableOpacity
                    key={s || 'all'}
                    style={[styles.pill, statusFilter === s && styles.pillActive]}
                    onPress={() => setStatusFilter(s)}
                  >
                    <Text style={[styles.pillText, statusFilter === s && styles.pillTextActive]}>
                      {s ? formatStatus(s) : 'All'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon="pricetag-outline"
              message="No bids found"
              subtitle={
                statusFilter || debouncedSearch
                  ? 'Try clearing filters or searching for a different lot.'
                  : 'New broker bidding activity will appear here.'
              }
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void refresh();
              }}
              tintColor={Colors.gold}
            />
          }
          ListFooterComponent={
            totalPages > 1 ? (
              <View style={styles.pagination}>
                <TouchableOpacity
                  onPress={prevPage}
                  disabled={page <= 1}
                  style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
                >
                  <Ionicons
                    name="chevron-back"
                    size={18}
                    color={page <= 1 ? Colors.textMuted : Colors.textPrimary}
                  />
                </TouchableOpacity>
                <Text style={styles.pageText}>
                  {page} / {totalPages}
                </Text>
                <TouchableOpacity
                  onPress={nextPage}
                  disabled={page >= totalPages}
                  style={[styles.pageBtn, page >= totalPages && styles.pageBtnDisabled]}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={page >= totalPages ? Colors.textMuted : Colors.textPrimary}
                  />
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

function SummaryCard({ label, value, tint }: { label: string; value: number; tint: string }) {
  return (
    <View style={summaryStyles.card}>
      <Text style={summaryStyles.label}>{label}</Text>
      <Text style={[summaryStyles.value, { color: tint }]}>{value}</Text>
    </View>
  );
}

const summaryStyles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
    ...Shadows.sm,
  },
  label: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  value: {
    ...Typography.h2,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  sortStrip: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  sortStripText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  listHeader: {
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  boardStatus: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 13,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.slate,
  },
  countBadge: {
    minWidth: 52,
    borderRadius: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.slate,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pills: {
    gap: 8,
    paddingRight: 12,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pillActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  pillText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  pillTextActive: {
    color: Colors.slate,
  },
  list: {
    paddingBottom: 100,
    gap: 0,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 6,
    flexWrap: 'wrap',
  },
  actionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    gap: 24,
  },
  pageBtn: {
    padding: 12,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pageBtnDisabled: {
    opacity: 0.4,
  },
  pageText: {
    fontSize: 14,
    color: Colors.textSecondary,
  },
});
