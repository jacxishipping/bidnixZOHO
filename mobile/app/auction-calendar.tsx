import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import MobileHeader from '@/components/MobileHeader';
import { ScreenLoadingState } from '@/components/LoadingState';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useGetOne } from '@/hooks/useApi';

type AuctionCalendarEntry = {
  yardNumber: string | null;
  laneName: string | null;
  saleName: string | null;
  saleDate: string | null;
  saleTime: string | null;
  itemCount: string | null;
  location: string | null;
  auctionState: 'live-now' | 'later-today' | 'upcoming' | 'unknown';
  viewListUrl: string | null;
  primaryUrl: string | null;
};

type AuctionCalendarDay = {
  date: string | null;
  label: string | null;
  entries: AuctionCalendarEntry[];
};

type AuctionCalendarResponse = {
  sourceUrl: string;
  days: AuctionCalendarDay[];
  totalEntries: number;
  syncedAt: string | null;
};

const stateCopy: Record<
  AuctionCalendarEntry['auctionState'],
  { label: string; color: string; backgroundColor: string }
> = {
  'live-now': {
    label: 'Live now',
    color: Colors.danger,
    backgroundColor: Colors.dangerLight,
  },
  'later-today': {
    label: 'Later today',
    color: Colors.warning,
    backgroundColor: Colors.warningLight,
  },
  upcoming: {
    label: 'Upcoming',
    color: Colors.brandBlueLight,
    backgroundColor: 'rgba(90, 130, 255, 0.12)',
  },
  unknown: {
    label: 'Scheduled',
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceRaised,
  },
};

const formatDay = (day: AuctionCalendarDay) => {
  if (!day.date) {
    return day.label ?? 'Unscheduled';
  }

  const date = new Date(day.date);

  if (Number.isNaN(date.getTime())) {
    return day.label ?? day.date;
  }

  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
};

const isToday = (dateValue: string | null) => {
  if (!dateValue) {
    return false;
  }

  const date = new Date(dateValue);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)
  );
};

export default function AuctionCalendarScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  const normalizedAccountId = accountId?.trim() || null;
  const [refreshRequest, setRefreshRequest] = useState(0);
  const endpoint = normalizedAccountId
    ? `/auction-accounts/${normalizedAccountId}/copart-auction-calendar`
    : null;
  const { data, initialLoading, refreshing, error } = useGetOne<AuctionCalendarResponse>(endpoint, {
    params: {
      refresh: refreshRequest > 0 ? true : undefined,
      attempt: refreshRequest || undefined,
    },
  });

  const days = useMemo(() => {
    if (!data?.days) {
      return [];
    }

    return [...data.days].sort((left, right) => {
      const todayOrder = Number(isToday(right.date)) - Number(isToday(left.date));
      if (todayOrder !== 0) {
        return todayOrder;
      }

      return (left.date ?? left.label ?? '').localeCompare(right.date ?? right.label ?? '');
    });
  }, [data?.days]);

  const requestFreshCalendar = useCallback(() => {
    setRefreshRequest((current) => current + 1);
  }, []);

  if (!normalizedAccountId) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Auction Calendar"
          subtitle="Browse upcoming Copart sale lanes."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="calendar-outline"
          message="Auction account unavailable"
          subtitle="Return to Live Auctions, refresh the Copart connection, and try again."
        />
      </View>
    );
  }

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Auction Calendar"
          subtitle="Loading upcoming Copart sale lanes."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading auction calendar..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Copart lane"
        title="Auction Calendar"
        subtitle={
          data
            ? `${data.totalEntries} auction${data.totalEntries === 1 ? '' : 's'} across ${data.days.length} day${data.days.length === 1 ? '' : 's'}`
            : 'Browse upcoming Copart sale lanes.'
        }
        statusText={
          refreshing
            ? 'Refreshing calendar...'
            : data?.syncedAt
              ? `Synced ${new Date(data.syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
              : 'Calendar snapshot'
        }
        backLabel="Live Auctions"
        onBackPress={() => router.back()}
        aside={
          <TouchableOpacity
            accessibilityLabel="Refresh auction calendar"
            disabled={refreshing}
            onPress={requestFreshCalendar}
            style={[styles.refreshButton, refreshing && styles.refreshButtonDisabled]}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={Colors.highlightSoft} />
            ) : (
              <Ionicons name="refresh" size={18} color={Colors.highlightSoft} />
            )}
          </TouchableOpacity>
        }
      />

      {error ? (
        <EmptyState
          icon="alert-circle-outline"
          message="Auction calendar unavailable"
          subtitle={error}
          onRetry={requestFreshCalendar}
        />
      ) : (
        <FlatList
          data={days}
          keyExtractor={(day, index) => `${day.date ?? day.label ?? 'unscheduled'}-${index}`}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={requestFreshCalendar}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="calendar-outline"
              message="No auction entries found"
              subtitle="Copart has not published sale lanes for this calendar yet."
              onRetry={requestFreshCalendar}
            />
          }
          renderItem={({ item: day }) => (
            <View style={styles.daySection}>
              <View style={styles.dayHeader}>
                <Text style={styles.dayTitle}>{formatDay(day)}</Text>
                {isToday(day.date) ? <Text style={styles.todayLabel}>Today</Text> : null}
              </View>
              {day.entries.map((entry, index) => {
                const state = stateCopy[entry.auctionState];
                const title =
                  entry.saleName ||
                  [entry.yardNumber, entry.laneName].filter(Boolean).join(' / ') ||
                  'Copart auction';
                const details = [
                  entry.location,
                  entry.saleTime,
                  entry.itemCount ? `${entry.itemCount} lots` : null,
                ]
                  .filter(Boolean)
                  .join(' | ');

                return (
                  <View
                    key={`${entry.yardNumber ?? 'yard'}-${entry.laneName ?? 'lane'}-${entry.saleTime ?? index}`}
                    style={styles.auctionCard}
                  >
                    <View style={styles.auctionHeader}>
                      <View style={styles.auctionCopy}>
                        <Text style={styles.auctionTitle}>{title}</Text>
                        {details ? <Text style={styles.auctionDetails}>{details}</Text> : null}
                      </View>
                      <View style={[styles.stateBadge, { backgroundColor: state.backgroundColor }]}>
                        <Text style={[styles.stateBadgeText, { color: state.color }]}>
                          {state.label}
                        </Text>
                      </View>
                    </View>
                    {entry.yardNumber || entry.laneName ? (
                      <Text style={styles.laneMeta}>
                        {[
                          entry.yardNumber ? `Yard ${entry.yardNumber}` : null,
                          entry.laneName ? `Lane ${entry.laneName}` : null,
                        ]
                          .filter(Boolean)
                          .join(' | ')}
                      </Text>
                    ) : null}
                    <View style={styles.auctionActionsRow}>
                      {(entry.auctionState === 'live-now' ||
                        entry.auctionState === 'later-today') &&
                      (entry.primaryUrl || (entry.yardNumber && entry.laneName)) ? (
                        <TouchableOpacity
                          onPress={() =>
                            router.push(
                              `/(tabs)/live-bidding?joinYard=${encodeURIComponent(entry.yardNumber ?? '')}&joinLane=${encodeURIComponent(entry.laneName ?? '')}&joinName=${encodeURIComponent(title)}&joinUrl=${encodeURIComponent(entry.primaryUrl ?? '')}` as never,
                            )
                          }
                          style={styles.joinLiveButton}
                        >
                          <Ionicons name="radio" size={14} color={Colors.background} />
                          <Text style={styles.joinLiveButtonText}>Join Live Auction</Text>
                        </TouchableOpacity>
                      ) : null}
                      {entry.viewListUrl ? (
                        <TouchableOpacity
                          onPress={() =>
                            router.push(
                              `/auction-sale-list?accountId=${encodeURIComponent(normalizedAccountId)}&url=${encodeURIComponent(entry.viewListUrl ?? '')}&yardNumber=${encodeURIComponent(entry.yardNumber ?? '')}&laneName=${encodeURIComponent(entry.laneName ?? '')}` as never,
                            )
                          }
                          style={styles.saleListButton}
                        >
                          <Text style={styles.saleListButtonText}>View sale list</Text>
                          <Ionicons name="chevron-forward" size={16} color={Colors.highlightSoft} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  refreshButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 40,
    height: 40,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  refreshButtonDisabled: {
    opacity: 0.6,
  },
  list: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 48,
    gap: Spacing.lg,
  },
  daySection: {
    gap: Spacing.sm,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  todayLabel: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  auctionCard: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: Spacing.lg,
    gap: Spacing.sm,
    ...Shadows.sm,
  },
  auctionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  auctionCopy: {
    flex: 1,
    gap: 4,
  },
  auctionTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  auctionDetails: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  stateBadge: {
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  stateBadgeText: {
    ...Typography.labelSm,
    fontWeight: '700',
  },
  laneMeta: {
    ...Typography.label,
    color: Colors.textMuted,
  },
  auctionActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    marginTop: 4,
  },
  joinLiveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.highlightSoft,
  },
  joinLiveButtonText: {
    ...Typography.label,
    fontWeight: '700',
    color: Colors.background,
  },
  saleListButton: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  saleListButtonText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
});
