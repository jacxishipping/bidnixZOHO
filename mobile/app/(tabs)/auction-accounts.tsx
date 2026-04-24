import { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGet, useMutation } from '@/hooks/useApi';
import StatusBadge from '@/components/StatusBadge';
import EmptyState from '@/components/EmptyState';
import { MiniSpinner, ScreenLoadingState } from '@/components/LoadingState';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';

type AuctionAccount = {
  id: string;
  username: string;
  platform: string;
  balance: number | null;
  status: string;
  lastChecked: string | null;
};

type CreateBody = {
  username: string;
  password: string;
  platform: string;
};

const PLATFORMS = ['COPART', 'IAAI', 'OTHER'];

function formatBalance(value: number | null) {
  if (value == null) {
    return 'Pending';
  }

  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

export default function AuctionAccountsScreen() {
  const insets = useSafeAreaInsets();
  const { data, loading, error, refresh } = useGet<AuctionAccount>('/auction-accounts', {
    pageSize: 50,
  });

  const createAccount = useMutation<AuctionAccount, CreateBody>('post', '/auction-accounts');
  const deleteAccount = useMutation<void, void>('delete', '/auction-accounts');
  const checkBalance = useMutation<AuctionAccount, void>('post', '/auction-accounts');

  const [modalVisible, setModalVisible] = useState(false);
  const [form, setForm] = useState({ username: '', password: '', platform: 'COPART' });
  const [saving, setSaving] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const accounts = data?.data ?? [];
  const headerMetrics = useMemo(
    () => [
      { label: 'Accounts', value: String(data?.total ?? accounts.length) },
      {
        label: 'Active',
        value: String(accounts.filter((account) => account.status === 'ACTIVE').length),
      },
      {
        label: 'Funded',
        value: String(accounts.filter((account) => (account.balance ?? 0) > 0).length),
      },
    ],
    [accounts, data?.total]
  );

  const handleCreate = useCallback(async () => {
    if (!form.username.trim() || !form.password.trim()) {
      Alert.alert('Validation', 'Username and password are required');
      return;
    }
    setSaving(true);
    try {
      await createAccount.mutate(form);
      setModalVisible(false);
      setForm({ username: '', password: '', platform: 'COPART' });
      refresh();
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not create account');
    } finally {
      setSaving(false);
    }
  }, [form, createAccount, refresh]);

  const handleDelete = useCallback(
    (account: AuctionAccount) => {
      Alert.alert('Delete Account', `Remove "${account.username}" from ${account.platform}?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccount.mutate(undefined as any, account.id);
              refresh();
            } catch (err: any) {
              Alert.alert('Error', err?.message ?? 'Delete failed');
            }
          },
        },
      ]);
    },
    [deleteAccount, refresh]
  );

  const handleCheckBalance = useCallback(
    async (account: AuctionAccount) => {
      setCheckingId(account.id);
      try {
        await checkBalance.mutate(undefined as any, `${account.id}/check`);
        refresh();
      } catch (err: any) {
        Alert.alert('Error', err?.message ?? 'Balance check failed');
      } finally {
        setCheckingId(null);
      }
    },
    [checkBalance, refresh]
  );

  const renderItem = useCallback(
    ({ item }: { item: AuctionAccount }) => (
      <View style={styles.accountCard}>
        <View style={styles.accountHeader}>
          <View style={styles.accountTitle}>
            <Text style={styles.accountUsername}>{item.username}</Text>
            <View style={styles.platformPill}>
              <Text style={styles.accountPlatform}>{item.platform}</Text>
            </View>
          </View>
          <StatusBadge status={item.status} />
        </View>

        <View style={styles.accountMeta}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Balance</Text>
            <Text style={styles.metaValue}>{formatBalance(item.balance)}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Last Checked</Text>
            <Text style={styles.metaValue}>
              {item.lastChecked ? new Date(item.lastChecked).toLocaleDateString() : 'Not synced'}
            </Text>
          </View>
        </View>

        <View style={styles.accountActions}>
          <TouchableOpacity
            style={styles.checkBtn}
            onPress={() => handleCheckBalance(item)}
            disabled={checkingId === item.id}
          >
            {checkingId === item.id ? (
              <MiniSpinner />
            ) : (
              <>
                <Ionicons name="refresh-outline" size={14} color={Colors.highlightSoft} />
                <Text style={styles.checkBtnText}>Check</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item)}>
            <Ionicons name="trash-outline" size={14} color={Colors.danger} />
            <Text style={styles.deleteBtnText}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    ),
    [handleCheckBalance, handleDelete, checkingId]
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerBadge}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.highlightSoft} />
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={() => setModalVisible(true)}>
            <Ionicons name="add" size={18} color={Colors.textInverse} />
          </TouchableOpacity>
        </View>

        <View style={styles.headerCopy}>
          <Text style={styles.title}>Auction Accounts</Text>
          <Text style={styles.count}>
            Keep connected buyer logins ready for balance checks, lane access, and bid placement.
          </Text>
        </View>

        <View style={styles.metricRow}>
          {headerMetrics.map((metric) => (
            <View key={metric.label} style={styles.metricCard}>
              <Text style={styles.metricLabel}>{metric.label}</Text>
              <Text style={styles.metricValue}>{metric.value}</Text>
            </View>
          ))}
        </View>
      </View>

      {loading && !data ? (
        <ScreenLoadingState label="Loading auction accounts…" />
      ) : error ? (
        <EmptyState
          icon="alert-circle-outline"
          title="Accounts unavailable"
          subtitle="We could not refresh auction accounts right now. Pull down to retry."
        />
      ) : (
        <FlatList
          data={accounts}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState
              icon="person-circle-outline"
              title="No linked accounts yet"
              subtitle="Add Copart, IAAI, or another auction login to keep balances and bidding lanes in sync."
            />
          }
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={refresh}
              tintColor={Colors.highlightSoft}
            />
          }
        />
      )}

      {/* Create modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={modal.overlay}>
          <View style={modal.sheet}>
            <View style={modal.sheetHeader}>
              <Text style={modal.sheetTitle}>Add Auction Account</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={modal.form} keyboardShouldPersistTaps="handled">
              <Text style={modal.label}>Platform</Text>
              <View style={modal.platformRow}>
                {PLATFORMS.map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[modal.platformBtn, form.platform === p && modal.platformBtnActive]}
                    onPress={() => setForm((f) => ({ ...f, platform: p }))}
                  >
                    <Text
                      style={[
                        modal.platformBtnText,
                        form.platform === p && modal.platformBtnTextActive,
                      ]}
                    >
                      {p}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={modal.label}>Username</Text>
              <TextInput
                style={modal.input}
                value={form.username}
                onChangeText={(v) => setForm((f) => ({ ...f, username: v }))}
                placeholder="auction_user"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
              />

              <Text style={modal.label}>Password</Text>
              <TextInput
                style={modal.input}
                value={form.password}
                onChangeText={(v) => setForm((f) => ({ ...f, password: v }))}
                placeholder="••••••••"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />

              <TouchableOpacity
                style={[modal.saveBtn, saving && modal.saveBtnDisabled]}
                onPress={handleCreate}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={Colors.textInverse} />
                ) : (
                  <Text style={modal.saveBtnText}>Save Account</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const modal = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    maxHeight: '80%',
    borderTopWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -8 },
    elevation: 8,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  form: {
    gap: 8,
  },
  label: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginBottom: 6,
    marginTop: 12,
    fontWeight: '500',
  },
  input: {
    backgroundColor: Colors.inputBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  platformRow: {
    flexDirection: 'row',
    gap: 8,
  },
  platformBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  platformBtnActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  platformBtnText: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  platformBtnTextActive: {
    color: Colors.textPrimary,
  },
  saveBtn: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 20,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textInverse,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingTop: 0,
  },
  header: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 20,
    borderRadius: 24,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 16,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    gap: 6,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  count: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  metricRow: {
    flexDirection: 'row',
    gap: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  addBtn: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 18,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 12,
  },
  accountCard: {
    backgroundColor: Colors.card,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  accountHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  accountTitle: {
    gap: 8,
  },
  accountUsername: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  platformPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  accountPlatform: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  accountMeta: {
    flexDirection: 'row',
    gap: 12,
  },
  metaItem: {
    flex: 1,
    gap: 4,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  metaLabel: {
    fontSize: 11,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaValue: {
    fontSize: 14,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  accountActions: {
    flexDirection: 'row',
    gap: 10,
  },
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  checkBtnText: {
    fontSize: 13,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  deleteBtnText: {
    fontSize: 13,
    color: Colors.danger,
    fontWeight: '700',
  },
});
