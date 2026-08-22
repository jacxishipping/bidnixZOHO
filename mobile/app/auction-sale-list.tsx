import { useMemo } from 'react';
import {
  FlatList,
  Image,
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

type SaleListLot = {
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  location: string | null;
  auctionDate: string | null;
  odometer: string | null;
  titleCode: string | null;
  damage: string | null;
  estimatedValue: number | null;
  currentBid: number | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  auctionState: string | null;
  engineType: string | null;
  cylinders: string | null;
  vin: string | null;
  saleName: string | null;
  itemNumber: string | null;
  myBid: number | null;
  aiReview?: {
    confidence: number;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string }>;
  };
};

type SaleListResponse = {
  details: {
    title: string;
    lane: string | null;
    start_time: string | null;
  };
  lots: SaleListLot[];
  rowCount: number;
};

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const vehicleName = (lot: SaleListLot) =>
  [lot.year, lot.make, lot.model].filter(Boolean).join(' ') || `Lot ${lot.lotNumber}`;

const aiSignal = (lot: SaleListLot) =>
  lot.aiReview?.signals.find((signal) => signal.severity === 'high') ??
  lot.aiReview?.signals.find((signal) => signal.severity === 'warning') ??
  lot.aiReview?.signals[0] ??
  null;

export default function AuctionSaleListScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { accountId, url, laneName, yardNumber } = useLocalSearchParams<{
    accountId?: string;
    url?: string;
    laneName?: string;
    yardNumber?: string;
  }>();
  const normalizedAccountId = accountId?.trim() || null;
  const saleListUrl = url?.trim() || null;
  const endpoint =
    normalizedAccountId && saleListUrl
      ? `/auction-accounts/${normalizedAccountId}/copart-sale-list?url=${encodeURIComponent(saleListUrl)}`
      : null;
  const { data, initialLoading, refreshing, error, refresh } =
    useGetOne<SaleListResponse>(endpoint);
  const title = useMemo(
    () =>
      data?.details.title || [yardNumber, laneName].filter(Boolean).join(' / ') || 'Auction Lots',
    [data?.details.title, laneName, yardNumber],
  );

  if (!endpoint) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Auction Lots"
          subtitle="Browse the lots published for a Copart sale lane."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="list-outline"
          message="Sale list unavailable"
          subtitle="This calendar entry does not include a valid Copart sale-list link."
        />
      </View>
    );
  }

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Auction Lots"
          subtitle="Securely loading Copart sale-list inventory."
          backLabel="Calendar"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading sale list..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Copart lane"
        title={title}
        subtitle={
          data
            ? `${data.lots.length} of ${data.rowCount} published lot${data.rowCount === 1 ? '' : 's'}${data.details.start_time ? ` · Starts ${data.details.start_time}` : ''}`
            : 'Browse the lots published for this sale lane.'
        }
        statusText={refreshing ? 'Refreshing lots...' : 'Sale list'}
        backLabel="Calendar"
        onBackPress={() => router.back()}
      />

      {error ? (
        <EmptyState
          icon="alert-circle-outline"
          message="Sale list unavailable"
          subtitle={error}
          onRetry={refresh}
        />
      ) : (
        <FlatList
          data={data?.lots ?? []}
          keyExtractor={(lot) => lot.lotNumber}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="car-outline"
              message="No lots published"
              subtitle="Copart has not published vehicle rows for this sale lane yet."
              onRetry={refresh}
            />
          }
          renderItem={({ item: lot }) => (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => router.push(`/lot/${lot.lotNumber}`)}
              style={styles.lotCard}
            >
              {lot.imageUrl ? (
                <Image source={{ uri: lot.imageUrl }} style={styles.image} />
              ) : (
                <View style={styles.imagePlaceholder}>
                  <Ionicons name="car-outline" size={22} color={Colors.textMuted} />
                </View>
              )}
              <View style={styles.lotCopy}>
                <Text style={styles.lotTitle} numberOfLines={1}>
                  {vehicleName(lot)}
                </Text>
                <Text style={styles.lotMeta} numberOfLines={1}>
                  Lot {lot.lotNumber}
                  {lot.itemNumber ? ` · Item ${lot.itemNumber}` : ''}
                </Text>
                <Text style={styles.lotMeta} numberOfLines={1}>
                  {[lot.location, lot.damage, lot.odometer].filter(Boolean).join(' · ') ||
                    'Details pending'}
                </Text>
                {lot.aiReview ? (
                  <Text
                    style={[
                      styles.aiMeta,
                      aiSignal(lot)?.severity === 'high'
                        ? styles.aiMetaHigh
                        : aiSignal(lot)?.severity === 'warning'
                          ? styles.aiMetaWarning
                          : styles.aiMetaInfo,
                    ]}
                    numberOfLines={1}
                  >
                    AI {lot.aiReview.confidence}% · {aiSignal(lot)?.title ?? 'No major concerns'}
                  </Text>
                ) : null}
                <View style={styles.valueRow}>
                  <Text style={styles.valueLabel}>Current</Text>
                  <Text style={styles.valueText}>
                    {lot.currentBid == null ? 'Open' : usd.format(lot.currentBid)}
                  </Text>
                  {lot.myBid != null ? (
                    <Text style={styles.myBidText}>My bid {usd.format(lot.myBid)}</Text>
                  ) : null}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
            </TouchableOpacity>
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
  list: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: 48,
    gap: Spacing.sm,
  },
  lotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: Spacing.md,
    ...Shadows.sm,
  },
  image: {
    width: 76,
    height: 58,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
  },
  imagePlaceholder: {
    width: 76,
    height: 58,
    borderRadius: Spacing.cardRadiusSm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
  },
  lotCopy: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  lotTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  lotMeta: {
    ...Typography.labelSm,
    color: Colors.textSecondary,
  },
  aiMeta: {
    ...Typography.labelSm,
    fontWeight: '700',
  },
  aiMetaHigh: {
    color: Colors.dangerDark,
  },
  aiMetaWarning: {
    color: Colors.warningDark,
  },
  aiMetaInfo: {
    color: Colors.brandBlue,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
  },
  valueLabel: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
  valueText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  myBidText: {
    ...Typography.labelSm,
    color: Colors.success,
  },
});
