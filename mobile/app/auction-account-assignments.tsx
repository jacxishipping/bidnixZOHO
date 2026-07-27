import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import { ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useGet, useMutation } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type GrantStatus = 'active' | 'suspended' | 'revoked';

type GrantListItem = {
  id: string;
  status: GrantStatus;
  startsAt: string | null;
  endsAt: string | null;
  canViewLiveBids: boolean;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideAuctionCredentials: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
  auctionAccount: { id: string; platform: string; email: string } | null;
  broker: { id: string; brokerCode: string; user: { name: string } } | null;
  customer: { id: string; customerCode: string | null; user: { name: string } } | null;
};

const statusStyle: Record<GrantStatus, { color: string; backgroundColor: string }> = {
  active: { color: Colors.success, backgroundColor: Colors.successLight },
  suspended: { color: Colors.warning, backgroundColor: Colors.warningLight },
  revoked: { color: Colors.danger, backgroundColor: Colors.dangerLight },
};

const formatStatus = (status: GrantStatus) => status[0].toUpperCase() + status.slice(1);

export default function AuctionAccountAssignmentsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const role = useAuthStore((state) => state.user?.role);
  const canManage = role === 'admin' || role === 'dealer' || role === 'broker';
  const [statusFilter, setStatusFilter] = useState<GrantStatus | 'all'>('active');
  const endpoint = `/auction-account-access-grants?limit=50&offset=0${
    statusFilter === 'all' ? '' : `&status=${statusFilter}`
  }`;
  const { data, initialLoading, refreshing, error, refresh } = useGet<GrantListItem>(endpoint, {
    pageSize: 50,
  });
  const action = useMutation<void, Record<string, never>>('post', '/auction-account-access-grants');
  const grants = data?.data ?? [];

  const summary = useMemo(
    () => ({
      active: grants.filter((grant) => grant.status === 'active').length,
      suspended: grants.filter((grant) => grant.status === 'suspended').length,
      revoked: grants.filter((grant) => grant.status === 'revoked').length,
    }),
    [grants],
  );

  const reload = useCallback(async () => {
    await refresh();
  }, [refresh]);

  const changeStatus = useCallback(
    (grant: GrantListItem, nextAction: 'suspend' | 'reinstate' | 'revoke') => {
      const actionLabel = nextAction === 'reinstate' ? 'reinstate' : nextAction;
      Alert.alert(
        `${actionLabel[0].toUpperCase()}${actionLabel.slice(1)} access`,
        `${actionLabel[0].toUpperCase()}${actionLabel.slice(1)} access for ${grant.broker?.user.name ?? grant.customer?.user.name ?? 'this member'}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: actionLabel[0].toUpperCase() + actionLabel.slice(1),
            style: nextAction === 'revoke' ? 'destructive' : 'default',
            onPress: () => {
              void (async () => {
                try {
                  await action.mutate({}, `${grant.id}/${nextAction}`);
                  await reload();
                } catch (actionError: any) {
                  Alert.alert(
                    'Access update failed',
                    actionError?.message ?? 'The access grant could not be updated.',
                  );
                }
              })();
            },
          },
        ],
      );
    },
    [action, reload],
  );

  if (!canManage) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Workspace access"
          title="Account Assignments"
          subtitle="Review who can access each auction account."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <EmptyState
          icon="shield-outline"
          message="Assignments unavailable"
          subtitle="Auction-account access management is limited to administrators, dealers, and brokers."
        />
      </View>
    );
  }

  if (initialLoading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Workspace access"
          title="Account Assignments"
          subtitle="Loading access grants and account permissions."
          backLabel="Back"
          onBackPress={() => router.back()}
        />
        <ScreenLoadingState label="Loading account assignments..." />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Workspace access"
        title="Account Assignments"
        subtitle="Control broker and customer permissions for connected auction accounts."
        statusText={`${data?.total ?? grants.length} grants`}
        backLabel="Accounts"
        onBackPress={() => router.back()}
      />

      <View style={styles.filterRow}>
        {(['active', 'suspended', 'revoked', 'all'] as const).map((status) => (
          <TouchableOpacity
            key={status}
            onPress={() => setStatusFilter(status)}
            style={[styles.filterChip, statusFilter === status && styles.filterChipActive]}
          >
            <Text
              style={[
                styles.filterChipText,
                statusFilter === status && styles.filterChipTextActive,
              ]}
            >
              {status === 'all' ? 'All' : `${formatStatus(status)} ${summary[status]}`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? (
        <EmptyState
          icon="alert-circle-outline"
          message="Assignments unavailable"
          subtitle={error}
          onRetry={() => void reload()}
        />
      ) : (
        <FlatList
          data={grants}
          keyExtractor={(grant) => grant.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void reload()}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="shield-checkmark-outline"
              message="No matching access grants"
              subtitle="Access grants will appear here as auction-account permissions are assigned."
              onRetry={() => void reload()}
            />
          }
          renderItem={({ item: grant }) => {
            const member =
              grant.broker?.user.name ?? grant.customer?.user.name ?? 'Unassigned member';
            const memberType = grant.broker ? 'Broker' : grant.customer ? 'Customer' : 'Member';
            const tone = statusStyle[grant.status];
            const permissions = [
              grant.canViewLiveBids ? 'Live view' : null,
              grant.canPlacePreBids ? 'Pre-bid' : null,
              grant.canPlaceLiveBids ? 'Live bid' : null,
              grant.canViewInvoices ? 'Invoices' : null,
              grant.canViewPayments ? 'Payments' : null,
            ].filter(Boolean);

            return (
              <View style={styles.grantCard}>
                <View style={styles.grantHeader}>
                  <View style={styles.grantCopy}>
                    <Text style={styles.memberName}>{member}</Text>
                    <Text style={styles.memberMeta}>
                      {memberType} ·{' '}
                      {grant.auctionAccount?.platform.toUpperCase() ?? 'Auction account'}
                    </Text>
                    <Text style={styles.memberMeta} numberOfLines={1}>
                      {grant.auctionAccount?.email ?? 'No account assigned'}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: tone.backgroundColor }]}>
                    <Text style={[styles.statusText, { color: tone.color }]}>
                      {formatStatus(grant.status)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.permissionLabel}>Permissions</Text>
                <Text style={styles.permissionValue}>
                  {permissions.length > 0 ? permissions.join(' · ') : 'No active permissions'}
                </Text>
                <View style={styles.actions}>
                  {grant.status === 'active' ? (
                    <TouchableOpacity
                      disabled={action.loading}
                      onPress={() => changeStatus(grant, 'suspend')}
                      style={styles.secondaryAction}
                    >
                      <Text style={styles.secondaryActionText}>Suspend</Text>
                    </TouchableOpacity>
                  ) : grant.status === 'suspended' ? (
                    <TouchableOpacity
                      disabled={action.loading}
                      onPress={() => changeStatus(grant, 'reinstate')}
                      style={styles.secondaryAction}
                    >
                      <Text style={styles.secondaryActionText}>Reinstate</Text>
                    </TouchableOpacity>
                  ) : null}
                  {grant.status !== 'revoked' ? (
                    <TouchableOpacity
                      disabled={action.loading}
                      onPress={() => changeStatus(grant, 'revoke')}
                      style={styles.dangerAction}
                    >
                      {action.loading ? (
                        <ActivityIndicator size="small" color={Colors.danger} />
                      ) : (
                        <Text style={styles.dangerActionText}>Revoke</Text>
                      )}
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
  },
  filterChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  filterChipActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: Colors.highlightSoft,
  },
  filterChipText: { ...Typography.labelSm, color: Colors.textSecondary },
  filterChipTextActive: { color: Colors.highlightSoft },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: 48, gap: Spacing.sm },
  grantCard: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.sm,
  },
  grantHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  grantCopy: { flex: 1, gap: 3, minWidth: 0 },
  memberName: { ...Typography.h5, color: Colors.slate },
  memberMeta: { ...Typography.labelSm, color: Colors.textSecondary },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: Spacing.cardRadiusSm,
    alignSelf: 'flex-start',
  },
  statusText: { ...Typography.labelSm, fontWeight: '700' },
  permissionLabel: { ...Typography.eyebrow, color: Colors.textMuted, marginTop: 2 },
  permissionValue: { ...Typography.label, color: Colors.slate },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secondaryAction: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
  },
  secondaryActionText: { ...Typography.label, color: Colors.highlightSoft },
  dangerAction: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerLight,
  },
  dangerActionText: { ...Typography.label, color: Colors.danger },
});
