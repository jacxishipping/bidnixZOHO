import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import EmptyState from '@/components/EmptyState';
import { MiniSpinner, ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import { useGet, useMutation } from '@/hooks/useApi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { destinationLabelForAlert, navigateFromAlert } from '@/lib/alert-navigation';
import { useAuthStore } from '@/store/auth-store';

type AlertItem = {
  id: string;
  title: string;
  body: string;
  type: string;
  createdAt: string;
  readAt: string | null;
  data?: {
    id?: string;
    route?: string;
  } | null;
};

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

type AlertSection = {
  title: string;
  data: (AlertItem | ActivityEvent)[];
  kind: 'alert' | 'activity';
};

function alertTone(type: string) {
  if (type.includes('won'))
    return { icon: 'trophy-outline' as const, color: Colors.success, bg: Colors.successLight };
  if (type.includes('lost') || type.includes('outbid'))
    return { icon: 'warning-outline' as const, color: Colors.warning, bg: Colors.warningLight };
  return {
    icon: 'notifications-outline' as const,
    color: Colors.highlightSoft,
    bg: 'rgba(157,178,255,0.12)',
  };
}

function formatTypeLabel(type: string) {
  if (type === 'bid_submitted') return 'Bid Live';
  if (type === 'bid_outbid') return 'Outbid';
  if (type === 'bid_won') return 'Sale Won';
  if (type === 'bid_lost') return 'Sale Closed';
  return type.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.round(diff / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function AlertsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const { data, refreshing, initialLoading, error, refresh, lastUpdatedAt } = useGet<AlertItem>(
    '/notifications',
    { pageSize: 50 },
  );
  const { data: activityData, refresh: refreshActivity } = useGet<ActivityEvent>('/activity', {
    pageSize: 20,
  });
  const markRead = useMutation<AlertItem, void>('patch', '/notifications');
  const markAllRead = useMutation<{ updated: number }, void>('patch', '/notifications');
  const [pendingAlertId, setPendingAlertId] = useState<string | null>(null);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  const unreadCount = useMemo(
    () => (data?.data ?? []).filter((item) => !item.readAt).length,
    [data],
  );
  const sections = useMemo<AlertSection[]>(() => {
    const allAlerts = data?.data ?? [];
    const unread = allAlerts.filter((item) => !item.readAt);
    const earlier = showUnreadOnly ? [] : allAlerts.filter((item) => item.readAt);
    const activity = showUnreadOnly ? [] : (activityData?.data ?? []);
    return [
      ...(unread.length ? [{ title: 'Unread', data: unread, kind: 'alert' as const }] : []),
      ...(earlier.length ? [{ title: 'Earlier', data: earlier, kind: 'alert' as const }] : []),
      ...(activity.length
        ? [{ title: 'Recent Activity', data: activity, kind: 'activity' as const }]
        : []),
    ];
  }, [data, activityData, showUnreadOnly]);

  const refreshLabel = useMemo(() => {
    if (refreshing) {
      return 'Refreshing alerts…';
    }

    if (!lastUpdatedAt) {
      return userRole === 'customer' ? 'My alerts & activity' : 'Live broker activity';
    }

    return `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [lastUpdatedAt, refreshing, userRole]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refresh();
      void refreshActivity();
    }, 30000);
    return () => clearInterval(timer);
  }, [refresh, refreshActivity]);

  const openAlert = useCallback(
    async (item: AlertItem) => {
      try {
        if (!item.readAt) {
          setPendingAlertId(item.id);
          await markRead.mutate(undefined as never, `${item.id}/read`);
          await refresh();
        }

        navigateFromAlert(router as never, { type: item.type, data: item.data });
      } finally {
        setPendingAlertId(null);
      }
    },
    [markRead, refresh, router],
  );

  const handleMarkAllRead = useCallback(async () => {
    await markAllRead.mutate(undefined as never, 'read-all');
    await Promise.all([refresh(), refreshActivity()]);
  }, [markAllRead, refresh, refreshActivity]);

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        title="Alerts"
        subtitle={
          userRole === 'customer'
            ? 'Bid updates, sale results, and your account activity.'
            : 'Live lane alerts for bid moves, sale results, and post-sale changes.'
        }
        statusText={refreshLabel}
        aside={
          <TouchableOpacity
            style={[
              styles.markAllButton,
              (markAllRead.loading || unreadCount === 0) && styles.markAllButtonDisabled,
            ]}
            onPress={() => void handleMarkAllRead()}
            disabled={markAllRead.loading || unreadCount === 0}
          >
            <Text style={styles.markAllText}>
              {markAllRead.loading ? 'Updating…' : 'Mark all read'}
            </Text>
          </TouchableOpacity>
        }
      />

      <View style={styles.summaryWrap}>
        <View style={styles.summaryCard}>
          <View>
            <Text style={styles.summaryEyebrow}>Unread</Text>
            <Text style={styles.summaryValue}>{unreadCount}</Text>
          </View>
          <View style={styles.summaryRight}>
            <Text style={styles.summaryMeta}>{refreshLabel}</Text>
            <TouchableOpacity
              style={[styles.filterToggle, showUnreadOnly && styles.filterToggleActive]}
              onPress={() => setShowUnreadOnly((prev) => !prev)}
            >
              <Text
                style={[styles.filterToggleText, showUnreadOnly && styles.filterToggleTextActive]}
              >
                Unread only
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {initialLoading ? (
        <ScreenLoadingState label="Loading alerts…" />
      ) : error ? (
        <EmptyState
          icon="notifications-outline"
          message="Failed to load alerts."
          subtitle="Check the backend connection, then pull to retry."
          onRetry={refresh}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionHeader}>{section.title}</Text>
          )}
          renderItem={({ item, index, section }) => {
            if ((section as AlertSection).kind === 'activity') {
              const event = item as ActivityEvent;
              const isLastInSection = index === section.data.length - 1;
              return (
                <View style={styles.timelineItem}>
                  <View style={styles.timelineColumn}>
                    <View style={styles.timelineDot} />
                    {!isLastInSection ? <View style={styles.timelineLine} /> : null}
                  </View>
                  <View style={styles.activityContent}>
                    <Text style={styles.activityType}>{event.type.replace(/_/g, ' ')}</Text>
                    <Text style={styles.alertTitle}>{event.title}</Text>
                    {event.body ? <Text style={styles.alertBody}>{event.body}</Text> : null}
                    <Text style={styles.alertMeta}>{relativeTime(event.createdAt)}</Text>
                  </View>
                </View>
              );
            }

            const alertItem = item as AlertItem;
            const tone = alertTone(alertItem.type);

            return (
              <TouchableOpacity
                style={[styles.alertCard, !alertItem.readAt && styles.alertCardUnread]}
                onPress={() => void openAlert(alertItem)}
              >
                <View style={[styles.alertIconWrap, { backgroundColor: tone.bg }]}>
                  <Ionicons name={tone.icon} size={16} color={tone.color} />
                </View>
                <View style={styles.alertCopy}>
                  <Text style={[styles.alertType, { color: tone.color }]}>
                    {formatTypeLabel(alertItem.type)}
                  </Text>
                  <Text style={styles.alertTitle}>{alertItem.title}</Text>
                  <Text style={styles.alertBody}>{alertItem.body}</Text>
                  <Text style={styles.alertMeta}>{relativeTime(alertItem.createdAt)}</Text>
                  <Text style={styles.alertActionLabel}>
                    {destinationLabelForAlert(alertItem.type, alertItem.data)}
                  </Text>
                </View>
                {pendingAlertId === alertItem.id ? (
                  <MiniSpinner />
                ) : !alertItem.readAt ? (
                  <View style={styles.unreadDot} />
                ) : (
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                )}
              </TouchableOpacity>
            );
          }}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void refresh();
                void refreshActivity();
              }}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="notifications-off-outline"
              message="No lane alerts yet."
              subtitle="New bid moves and sale updates will land here."
              onRetry={refresh}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: 16, marginBottom: 14, gap: 8 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: Colors.highlightSoft, fontSize: 13, fontWeight: '700' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: Colors.slate, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, lineHeight: 19, color: Colors.textSecondary },
  summaryCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 12,
    ...Shadows.sm,
  },
  summaryWrap: {
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  summaryEyebrow: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  summaryValue: {
    ...Typography.display,
    fontWeight: '700',
    color: Colors.slate,
    marginTop: 4,
  },
  summaryMeta: { fontSize: 12, color: Colors.highlightSoft, fontWeight: '700' },
  markAllButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  markAllButtonDisabled: { opacity: 0.55 },
  markAllText: { color: Colors.highlightSoft, fontSize: 12, fontWeight: '700' },
  list: { paddingHorizontal: 16, paddingBottom: 100, gap: 12 },
  sectionHeader: {
    ...Typography.eyebrow,
    color: Colors.textMuted,
    marginBottom: 8,
    marginTop: 4,
  },
  alertCard: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    ...Shadows.sm,
  },
  alertCardUnread: { borderColor: Colors.highlightSoft },
  alertIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertCopy: { flex: 1, gap: 5 },
  alertType: { ...Typography.eyebrow },
  alertTitle: { ...Typography.h5, fontSize: 15, color: Colors.slate },
  alertBody: { ...Typography.bodySm, color: Colors.textSecondary },
  alertMeta: { ...Typography.labelSm, color: Colors.textMuted },
  alertActionLabel: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.highlightSoft,
    marginTop: 6,
  },
  summaryRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  filterToggle: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterToggleActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.3)',
  },
  filterToggleText: {
    ...Typography.label,
    color: Colors.textMuted,
  },
  filterToggleTextActive: {
    color: Colors.highlightSoft,
  },
  timelineItem: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 12,
  },
  timelineColumn: {
    width: 16,
    alignItems: 'center',
    paddingTop: 4,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.textMuted,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.border,
    marginTop: 4,
    minHeight: 24,
  },
  activityContent: {
    flex: 1,
    paddingBottom: 18,
    gap: 4,
  },
  activityType: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: Colors.textMuted,
  },
});
