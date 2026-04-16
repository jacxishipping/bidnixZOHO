import { View, StyleSheet } from 'react-native';

import Colors from '@/constants/colors';
import AnimatedSkeleton from '@/components/AnimatedSkeleton';

type ListVariant = 'vehicle' | 'bid' | 'purchase';

export function ScreenListSkeleton({ variant, count = 4 }: { variant: ListVariant; count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, index) => (
        <View key={`${variant}-${index}`}>
          {variant === 'vehicle' ? <VehicleCardSkeleton /> : null}
          {variant === 'bid' ? <BidCardSkeleton /> : null}
          {variant === 'purchase' ? <PurchaseCardSkeleton /> : null}
        </View>
      ))}
    </View>
  );
}

export function DashboardSkeleton() {
  return (
    <View style={styles.dashboard}>
      <View style={styles.heroCard}>
        <AnimatedSkeleton style={styles.heroEyebrow} />
        <AnimatedSkeleton style={styles.heroHeadline} />
        <AnimatedSkeleton style={styles.heroMeta} />
        <View style={styles.heroRow}>
          <AnimatedSkeleton style={styles.heroPill} />
          <AnimatedSkeleton style={styles.heroPill} />
          <AnimatedSkeleton style={styles.heroPill} />
        </View>
        <AnimatedSkeleton style={styles.marketStrip} />
      </View>

      <View style={styles.statsGrid}>
        {Array.from({ length: 6 }).map((_, index) => (
          <View key={`stat-${index}`} style={styles.statCard}>
            <AnimatedSkeleton style={styles.statLabel} />
            <AnimatedSkeleton style={styles.statValue} />
          </View>
        ))}
      </View>

      <View style={styles.section}>
        <AnimatedSkeleton style={styles.sectionTitle} />
        <View style={styles.quickActions}>
          {Array.from({ length: 4 }).map((_, index) => (
            <AnimatedSkeleton key={`action-${index}`} style={styles.quickAction} />
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <AnimatedSkeleton style={styles.sectionTitle} />
        {Array.from({ length: 3 }).map((_, index) => (
          <AnimatedSkeleton key={`attention-${index}`} style={styles.inlineCard} />
        ))}
      </View>
    </View>
  );
}

function VehicleCardSkeleton() {
  return (
    <View style={styles.card}>
      <AnimatedSkeleton style={styles.vehicleImage} />
      <AnimatedSkeleton style={styles.lineWide} />
      <AnimatedSkeleton style={styles.lineMedium} />
      <AnimatedSkeleton style={styles.lineNarrow} />
      <View style={styles.row}>
        <AnimatedSkeleton style={styles.badge} />
        <AnimatedSkeleton style={styles.valueChip} />
      </View>
    </View>
  );
}

function BidCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.bidTopRow}>
        <AnimatedSkeleton style={styles.bidThumb} />
        <View style={styles.bidCopy}>
          <View style={styles.row}>
            <AnimatedSkeleton style={styles.amount} />
            <AnimatedSkeleton style={styles.badge} />
          </View>
          <AnimatedSkeleton style={styles.lineMedium} />
          <AnimatedSkeleton style={styles.lineNarrow} />
        </View>
      </View>
    </View>
  );
}

function PurchaseCardSkeleton() {
  return (
    <View style={styles.card}>
      <AnimatedSkeleton style={styles.purchaseImage} />
      <View style={styles.row}>
        <AnimatedSkeleton style={styles.lineMedium} />
        <AnimatedSkeleton style={styles.badge} />
      </View>
      <AnimatedSkeleton style={styles.lineWide} />
      <AnimatedSkeleton style={styles.lineWide} />
      <AnimatedSkeleton style={styles.lineMedium} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 12,
  },
  dashboard: {
    gap: 20,
  },
  heroCard: {
    backgroundColor: Colors.card,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    gap: 14,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.24,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  heroEyebrow: {
    width: 112,
    height: 12,
    borderRadius: 6,
  },
  heroHeadline: {
    width: '92%',
    height: 52,
    borderRadius: 14,
  },
  heroMeta: {
    width: 132,
    height: 12,
    borderRadius: 6,
  },
  heroRow: {
    flexDirection: 'row',
    gap: 10,
  },
  heroPill: {
    flex: 1,
    height: 70,
    borderRadius: 18,
  },
  marketStrip: {
    width: '100%',
    height: 52,
    borderRadius: 18,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  statCard: {
    width: '48.5%',
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  statLabel: {
    width: '55%',
    height: 12,
    borderRadius: 6,
  },
  statValue: {
    width: '42%',
    height: 28,
    borderRadius: 8,
  },
  section: {
    gap: 12,
  },
  sectionTitle: {
    width: 154,
    height: 20,
    borderRadius: 8,
  },
  quickActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  quickAction: {
    width: '48%',
    height: 96,
    borderRadius: 20,
  },
  inlineCard: {
    width: '100%',
    height: 74,
    borderRadius: 18,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  vehicleImage: {
    width: '100%',
    height: 160,
    borderRadius: 18,
  },
  purchaseImage: {
    width: '100%',
    height: 140,
    borderRadius: 16,
  },
  lineWide: {
    width: '88%',
    height: 14,
    borderRadius: 7,
  },
  lineMedium: {
    width: '64%',
    height: 12,
    borderRadius: 6,
  },
  lineNarrow: {
    width: '42%',
    height: 12,
    borderRadius: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  badge: {
    width: 82,
    height: 24,
    borderRadius: 999,
  },
  valueChip: {
    width: 76,
    height: 20,
    borderRadius: 10,
  },
  bidTopRow: {
    flexDirection: 'row',
    gap: 12,
  },
  bidThumb: {
    width: 74,
    height: 74,
    borderRadius: 16,
  },
  bidCopy: {
    flex: 1,
    gap: 10,
  },
  amount: {
    width: 112,
    height: 24,
    borderRadius: 8,
  },
});