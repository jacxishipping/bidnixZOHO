import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import EmptyState from '@/components/EmptyState';
import MobileHeader from '@/components/MobileHeader';
import StatusBadge from '@/components/StatusBadge';
import { ScreenLoadingState } from '@/components/LoadingState';
import { useGet, useMutation } from '@/hooks/useApi';
import { get } from '@/lib/api';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useAuthStore, type UserRole } from '@/store/auth-store';
import { useUiStore } from '@/store/ui-store';

type AuctionAccount = {
  id: string;
  dealerId: string;
  platform: 'copart' | 'iaai';
  email: string;
  status: string;
  lastRunStatus: string | null;
  lastExtractedValue: string | null;
  lastSessionExpiresAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type DealerRecord = {
  id: string;
  name: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
};

type CreateAuctionAccountBody = {
  dealerId: string;
  platform: 'copart' | 'iaai';
  email: string;
  password: string;
  status: string;
};

type FormState = {
  dealerId: string;
  platform: 'copart' | 'iaai';
  email: string;
  password: string;
  status: string;
};

type AuctionAccountSetupStatus = {
  setupStatus: 'pending' | 'running' | 'succeeded' | 'failed' | null;
  setupLastError: string | null;
};

const PLATFORM_OPTIONS: { value: 'copart' | 'iaai'; label: string }[] = [
  { value: 'copart', label: 'Copart' },
  { value: 'iaai', label: 'IAAI' },
];

const INITIAL_FORM: FormState = {
  dealerId: '',
  platform: 'copart',
  email: '',
  password: '',
  status: 'active',
};

const COPART_SETUP_TIMEOUT_MS = 3 * 60 * 1000;
const COPART_SETUP_POLL_INTERVAL_MS = 4_000;

const wait = (durationMs: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, durationMs);
  });

const waitForCopartSetup = async (accountId: string) => {
  const timeoutAt = Date.now() + COPART_SETUP_TIMEOUT_MS;

  while (Date.now() < timeoutAt) {
    const setup = await get<AuctionAccountSetupStatus>(
      `/auction-accounts/${accountId}/setup-status`,
    );

    if (setup.setupStatus === 'succeeded') {
      return;
    }

    if (setup.setupStatus === 'failed') {
      throw new Error(
        setup.setupLastError ??
          'Copart verification failed. Confirm the account credentials and retry setup.',
      );
    }

    await wait(COPART_SETUP_POLL_INTERVAL_MS);
  }

  throw new Error(
    'Copart setup is still running. The account was saved; refresh this screen to check again.',
  );
};

function formatRelativeSync(value: string | null) {
  if (!value) {
    return 'Not synced yet';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not synced yet';
  }

  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPlatform(value: AuctionAccount['platform']) {
  return value === 'copart' ? 'Copart' : 'IAAI';
}

function getManageCopy(role: UserRole | undefined) {
  if (role === 'admin') {
    return 'Link dealer Copart and IAAI credentials, keep sessions fresh, and unlock the live lane feed.';
  }

  if (role === 'dealer') {
    return 'Link your dealer auction credentials here so your team can use live lanes and remote bidding.';
  }

  return 'Auction accounts are linked by your dealer admins. You can review the workspace connection status here.';
}

export default function AccountsScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const setLiveSyncNotice = useUiStore((state) => state.setLiveSyncNotice);
  const canManageAccounts = user?.role === 'admin' || user?.role === 'dealer';
  const canManageAssignments = canManageAccounts || user?.role === 'broker';

  const {
    data: accountsData,
    loading: accountsLoading,
    refreshing: accountsRefreshing,
    error: accountsError,
    refresh: refreshAccounts,
  } = useGet<AuctionAccount>('/auction-accounts', {
    pageSize: 50,
  });

  const {
    data: dealersData,
    loading: dealersLoading,
    error: dealersError,
  } = useGet<DealerRecord>('/dealers', {
    pageSize: 100,
  });

  const createAccount = useMutation<AuctionAccount, CreateAuctionAccountBody>(
    'post',
    '/auction-accounts',
  );
  const deleteAccount = useMutation<void, void>('delete', '/auction-accounts');
  const runCopartSync = useMutation<void, void>('post', '/auction-accounts');

  const [modalVisible, setModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);

  const accounts = useMemo(() => accountsData?.data ?? [], [accountsData?.data]);
  const dealers = useMemo(() => dealersData?.data ?? [], [dealersData?.data]);

  const accessibleDealers = useMemo(() => {
    if (user?.role === 'admin') {
      return dealers;
    }

    if (user?.role === 'dealer') {
      return dealers.filter((dealer) => dealer.owner.id === user.id);
    }

    return [];
  }, [dealers, user]);

  const dealerNameById = useMemo(
    () => new Map(dealers.map((dealer) => [dealer.id, dealer.name] as const)),
    [dealers],
  );

  useEffect(() => {
    if (canManageAccounts && accessibleDealers.length === 1 && !form.dealerId) {
      setForm((current) => ({ ...current, dealerId: accessibleDealers[0].id }));
    }
  }, [accessibleDealers, canManageAccounts, form.dealerId]);

  const headerMetrics = useMemo(
    () => [
      { label: 'Accounts', value: String(accountsData?.total ?? accounts.length) },
      {
        label: 'Active',
        value: String(
          accounts.filter((account) => account.status.toLowerCase() === 'active').length,
        ),
      },
      {
        label: 'Synced',
        value: String(accounts.filter((account) => account.lastRunStatus === 'success').length),
      },
    ],
    [accounts, accountsData?.total],
  );

  const setupDisabledReason = useMemo(() => {
    if (!canManageAccounts) {
      return 'Only admin and dealer workspaces can link auction accounts from mobile.';
    }

    if (dealersLoading) {
      return 'Loading dealer workspace…';
    }

    if (accessibleDealers.length === 0) {
      return user?.role === 'dealer'
        ? 'No dealer workspace is assigned to this dealer login.'
        : 'Create or sync a dealer workspace before linking auction accounts.';
    }

    return null;
  }, [accessibleDealers.length, canManageAccounts, dealersLoading, user?.role]);

  const handleCreate = useCallback(async () => {
    if (!canManageAccounts) {
      Alert.alert('Access restricted', 'Only admin and dealer users can link auction accounts.');
      return;
    }

    if (!form.dealerId) {
      Alert.alert(
        'Dealer required',
        'Choose the dealer workspace that should own this Copart account.',
      );
      return;
    }

    if (!form.email.trim() || !form.password.trim()) {
      Alert.alert('Missing details', 'Auction account email and password are required.');
      return;
    }

    setSaving(true);
    try {
      const createdAccount = await createAccount.mutate({
        dealerId: form.dealerId,
        platform: form.platform,
        email: form.email.trim(),
        password: form.password,
        status: form.status,
      });

      if (createdAccount.platform === 'copart') {
        await waitForCopartSetup(createdAccount.id);
      }

      setModalVisible(false);
      setForm({
        ...INITIAL_FORM,
        dealerId: accessibleDealers.length === 1 ? accessibleDealers[0].id : '',
      });
      await refreshAccounts();
      Alert.alert(
        'Auction account linked',
        createdAccount.platform === 'copart'
          ? 'Copart verification completed. The live lane is ready to use.'
          : 'The auction account is ready to manage.',
      );
    } catch (error: any) {
      Alert.alert('Link failed', error?.message ?? 'The auction account could not be linked.');
    } finally {
      setSaving(false);
    }
  }, [accessibleDealers, canManageAccounts, createAccount, form, refreshAccounts]);

  const handleDelete = useCallback(
    (account: AuctionAccount) => {
      Alert.alert(
        'Remove Auction Account',
        `Remove ${account.email} from ${formatPlatform(account.platform)} for this workspace?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteAccount.mutate(undefined as never, account.id);
                await refreshAccounts();
              } catch (error: any) {
                Alert.alert(
                  'Remove failed',
                  error?.message ?? 'The auction account could not be removed.',
                );
              }
            },
          },
        ],
      );
    },
    [deleteAccount, refreshAccounts],
  );

  const handleRunSync = useCallback(
    async (account: AuctionAccount) => {
      if (account.platform !== 'copart') {
        Alert.alert(
          'Unsupported platform',
          'Run Sync Now is currently available for Copart accounts only.',
        );
        return;
      }

      setSyncingAccountId(account.id);

      try {
        await runCopartSync.mutate(undefined as never, `${account.id}/copart-session`);
        setLiveSyncNotice({ accountId: account.id, at: Date.now() });
        await refreshAccounts();
        router.push('/(tabs)/live-bidding');
      } catch (error: any) {
        Alert.alert('Sync failed', error?.message ?? 'The Copart sync could not be started.');
      } finally {
        setSyncingAccountId(null);
      }
    },
    [refreshAccounts, router, runCopartSync, setLiveSyncNotice],
  );

  const renderAccount = useCallback(
    ({ item }: { item: AuctionAccount }) => (
      <View style={styles.accountCard}>
        <View style={styles.accountHeader}>
          <View style={styles.accountCopy}>
            <Text style={styles.accountEmail}>{item.email}</Text>
            <View style={styles.inlineMetaRow}>
              <View style={styles.platformPill}>
                <Text style={styles.platformPillText}>{formatPlatform(item.platform)}</Text>
              </View>
              <Text style={styles.workspaceText}>
                {dealerNameById.get(item.dealerId) ?? 'Dealer workspace'}
              </Text>
            </View>
          </View>
          <StatusBadge status={item.status} />
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metricTile}>
            <Text style={styles.metricTileLabel}>Last Run</Text>
            <Text style={styles.metricTileValue}>{formatRelativeSync(item.lastRunAt)}</Text>
          </View>
          <View style={styles.metricTile}>
            <Text style={styles.metricTileLabel}>Run Status</Text>
            <Text style={styles.metricTileValue}>
              {item.lastRunStatus ? item.lastRunStatus.replace(/_/g, ' ') : 'Awaiting sync'}
            </Text>
          </View>
        </View>

        <Text style={styles.summaryText}>
          {item.lastExtractedValue ??
            'No Copart snapshot has been captured yet. Run a sync to populate the live lane and dashboard details.'}
        </Text>

        {canManageAccounts ? (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[
                styles.syncButton,
                (syncingAccountId === item.id || item.platform !== 'copart') &&
                  styles.syncButtonDisabled,
              ]}
              onPress={() => void handleRunSync(item)}
              disabled={syncingAccountId === item.id || item.platform !== 'copart'}
            >
              {syncingAccountId === item.id ? (
                <ActivityIndicator size="small" color={Colors.highlightSoft} />
              ) : (
                <>
                  <Ionicons name="refresh-outline" size={15} color={Colors.highlightSoft} />
                  <Text style={styles.syncButtonText}>Run Sync Now</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.deleteButton} onPress={() => handleDelete(item)}>
              <Ionicons name="trash-outline" size={15} color={Colors.danger} />
              <Text style={styles.deleteButtonText}>Remove</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    ),
    [canManageAccounts, dealerNameById, handleDelete, handleRunSync, syncingAccountId],
  );

  const screenError = accountsError ?? (canManageAccounts ? dealersError : null);

  return (
    <View style={styles.container}>
      <MobileHeader
        eyebrow="Workspace setup"
        title="Auction Accounts"
        subtitle={getManageCopy(user?.role)}
        statusText={
          setupDisabledReason ??
          `${accounts.length} linked account${accounts.length === 1 ? '' : 's'}`
        }
        backLabel="Back"
        onBackPress={() => router.back()}
        aside={
          canManageAssignments ? (
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityLabel="Manage account assignments"
                style={styles.assignmentsButton}
                onPress={() => router.push('/auction-account-assignments' as never)}
              >
                <Ionicons name="shield-checkmark-outline" size={18} color={Colors.highlightSoft} />
              </TouchableOpacity>
              {canManageAccounts ? (
                <TouchableOpacity
                  style={[styles.addButton, setupDisabledReason && styles.addButtonDisabled]}
                  onPress={() => setModalVisible(true)}
                  disabled={Boolean(setupDisabledReason)}
                >
                  <Ionicons name="add" size={18} color={Colors.background} />
                </TouchableOpacity>
              ) : null}
            </View>
          ) : undefined
        }
      />

      <View style={styles.metricStrip}>
        {headerMetrics.map((metric) => (
          <View key={metric.label} style={styles.headerMetricCard}>
            <Text style={styles.headerMetricLabel}>{metric.label}</Text>
            <Text style={styles.headerMetricValue}>{metric.value}</Text>
          </View>
        ))}
      </View>

      {accountsLoading && !accountsData ? (
        <ScreenLoadingState label="Loading auction accounts…" />
      ) : screenError ? (
        <EmptyState
          icon="alert-circle-outline"
          title="Accounts unavailable"
          subtitle={screenError}
        />
      ) : (
        <FlatList
          data={accounts}
          keyExtractor={(item) => item.id}
          renderItem={renderAccount}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={accountsRefreshing}
              onRefresh={() => void refreshAccounts()}
              tintColor={Colors.highlightSoft}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="link-outline"
              title={canManageAccounts ? 'No linked accounts yet' : 'No auction accounts linked'}
              subtitle={
                canManageAccounts
                  ? 'Add a Copart or IAAI account to unlock live lane sync and remote bidding for this dealer workspace.'
                  : 'Your dealer admin has not linked an auction account for this workspace yet.'
              }
            />
          }
          ListFooterComponent={
            setupDisabledReason ? (
              <View style={styles.footerCard}>
                <Ionicons
                  name="information-circle-outline"
                  size={16}
                  color={Colors.highlightSoft}
                />
                <Text style={styles.footerCardText}>{setupDisabledReason}</Text>
              </View>
            ) : null
          }
        />
      )}

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={styles.modalCopy}>
                <Text style={styles.modalTitle}>Link Auction Account</Text>
                <Text style={styles.modalSubtitle}>
                  Save the Copart or IAAI credentials that should back this dealer workspace.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Platform</Text>
              <View style={styles.platformRow}>
                {PLATFORM_OPTIONS.map((option) => {
                  const active = form.platform === option.value;

                  return (
                    <TouchableOpacity
                      key={option.value}
                      style={[styles.platformButton, active && styles.platformButtonActive]}
                      onPress={() => setForm((current) => ({ ...current, platform: option.value }))}
                    >
                      <Text
                        style={[
                          styles.platformButtonText,
                          active && styles.platformButtonTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Dealer Workspace</Text>
              <View style={styles.dealerList}>
                {accessibleDealers.map((dealer) => {
                  const active = form.dealerId === dealer.id;

                  return (
                    <TouchableOpacity
                      key={dealer.id}
                      style={[styles.dealerOption, active && styles.dealerOptionActive]}
                      onPress={() => setForm((current) => ({ ...current, dealerId: dealer.id }))}
                    >
                      <Text
                        style={[styles.dealerOptionTitle, active && styles.dealerOptionTitleActive]}
                      >
                        {dealer.name}
                      </Text>
                      <Text
                        style={[styles.dealerOptionMeta, active && styles.dealerOptionMetaActive]}
                      >
                        {dealer.owner.email}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Account Email</Text>
              <TextInput
                style={styles.input}
                value={form.email}
                onChangeText={(value) => setForm((current) => ({ ...current, email: value }))}
                placeholder="buyer@copart.com"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
              />

              <Text style={styles.fieldLabel}>Account Password</Text>
              <TextInput
                style={styles.input}
                value={form.password}
                onChangeText={(value) => setForm((current) => ({ ...current, password: value }))}
                placeholder="••••••••"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />

              <TouchableOpacity
                style={[styles.saveButton, saving && styles.saveButtonDisabled]}
                onPress={() => void handleCreate()}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={Colors.textInverse} />
                ) : (
                  <Text style={styles.saveButtonText}>Link Account</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingTop: 56,
  },
  addButton: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonDisabled: {
    opacity: 0.45,
  },
  metricStrip: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  headerMetricCard: {
    flex: 1,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: 14,
    gap: 4,
    ...Shadows.sm,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  assignmentsButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerMetricLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  headerMetricValue: {
    ...Typography.h2,
    color: Colors.slate,
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 120,
    gap: 12,
  },
  accountCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    ...Shadows.md,
  },
  accountHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  accountCopy: {
    flex: 1,
    gap: 6,
  },
  accountEmail: {
    ...Typography.h4,
    color: Colors.slate,
  },
  inlineMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  platformPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  platformPillText: {
    ...Typography.labelSm,
    color: Colors.highlightSoft,
  },
  workspaceText: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricTile: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Spacing.cardRadiusSm,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  metricTileLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  metricTileValue: {
    ...Typography.label,
    fontSize: 13,
    color: Colors.slate,
    lineHeight: 18,
  },
  summaryText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  syncButtonDisabled: {
    opacity: 0.55,
  },
  syncButtonText: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  deleteButtonText: {
    ...Typography.label,
    color: Colors.danger,
  },
  footerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 14,
    borderRadius: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  footerCardText: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: Colors.overlay,
  },
  modalSheet: {
    maxHeight: '84%',
    backgroundColor: Colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    gap: 16,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -8 },
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  modalCopy: {
    flex: 1,
    gap: 4,
  },
  modalTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  modalSubtitle: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  fieldLabel: {
    marginTop: 12,
    marginBottom: 8,
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  platformRow: {
    flexDirection: 'row',
    gap: 8,
  },
  platformButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  platformButtonActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  platformButtonText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  platformButtonTextActive: {
    color: Colors.highlightSoft,
  },
  dealerList: {
    gap: 8,
  },
  dealerOption: {
    padding: 16,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  dealerOptionActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  dealerOptionTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  dealerOptionTitleActive: {
    color: Colors.highlightSoft,
  },
  dealerOptionMeta: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  dealerOptionMetaActive: {
    color: Colors.slate,
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 15,
    fontSize: 15,
    color: Colors.slate,
  },
  saveButton: {
    marginTop: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: Spacing.cardRadiusSm,
    minHeight: Spacing.btnH,
    backgroundColor: Colors.gold,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    ...Typography.h5,
    color: Colors.textInverse,
  },
});
