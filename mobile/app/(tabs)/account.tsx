import { useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import EmptyState from '@/components/EmptyState';
import { ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import StatusBadge from '@/components/StatusBadge';
import Colors from '@/constants/colors';
import { useGet, useMutation } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type CustomerPolicy = {
  id: string;
  maxBidAmount: number | string | null;
  maxActiveVehicles: number | null;
  maxDailyBids: number | null;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  notes: string | null;
  updatedAt: string;
};

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

type PolicyPayload = {
  customerId?: string;
  maxBidAmount?: number;
  maxActiveVehicles?: number;
  maxDailyBids?: number;
  allowLiveBidding?: boolean;
  allowPreBidding?: boolean;
  canSeeAuctionName?: boolean;
  canSeeSellerName?: boolean;
  canSeeExactFees?: boolean;
  canSeeMaxBid?: boolean;
  canSeeUnscheduledVehicles?: boolean;
  notes?: string;
};

type PolicyFormState = {
  maxBidAmount: string;
  maxActiveVehicles: string;
  maxDailyBids: string;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  notes: string;
};

const defaultPolicyForm: PolicyFormState = {
  maxBidAmount: '',
  maxActiveVehicles: '',
  maxDailyBids: '',
  allowLiveBidding: true,
  allowPreBidding: true,
  canSeeAuctionName: true,
  canSeeSellerName: true,
  canSeeExactFees: false,
  canSeeMaxBid: false,
  canSeeUnscheduledVehicles: false,
  notes: '',
};

function formatTypeLabel(type: string) {
  return type.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const user = useAuthStore((state) => state.user);
  const policyFeed = useGet<CustomerPolicy>('/customer-policies', { pageSize: 1 });
  const activityFeed = useGet<ActivityEvent>('/activity', { pageSize: 12 });
  const savePolicy = useMutation<CustomerPolicy, PolicyPayload>('post', '/customer-policies');
  const [formState, setFormState] = useState<PolicyFormState>(defaultPolicyForm);
  const [version, setVersion] = useState(0);

  const policy = policyFeed.data?.data?.[0] ?? null;
  const activity = activityFeed.data?.data ?? [];
  const loading = policyFeed.initialLoading || activityFeed.initialLoading;
  const error = policyFeed.error ?? activityFeed.error;

  useEffect(() => {
    if (!policy) {
      setFormState(defaultPolicyForm);
      return;
    }

    setFormState({
      maxBidAmount: policy.maxBidAmount === null ? '' : String(policy.maxBidAmount),
      maxActiveVehicles: policy.maxActiveVehicles === null ? '' : String(policy.maxActiveVehicles),
      maxDailyBids: policy.maxDailyBids === null ? '' : String(policy.maxDailyBids),
      allowLiveBidding: policy.allowLiveBidding,
      allowPreBidding: policy.allowPreBidding,
      canSeeAuctionName: policy.canSeeAuctionName,
      canSeeSellerName: policy.canSeeSellerName,
      canSeeExactFees: policy.canSeeExactFees,
      canSeeMaxBid: policy.canSeeMaxBid,
      canSeeUnscheduledVehicles: policy.canSeeUnscheduledVehicles,
      notes: policy.notes ?? '',
    });
  }, [policy, version]);

  const refresh = async () => {
    await Promise.all([policyFeed.refresh(), activityFeed.refresh()]);
  };

  const onSave = async () => {
    await savePolicy.mutate({
      maxBidAmount: formState.maxBidAmount ? Number(formState.maxBidAmount) : undefined,
      maxActiveVehicles: formState.maxActiveVehicles ? Number(formState.maxActiveVehicles) : undefined,
      maxDailyBids: formState.maxDailyBids ? Number(formState.maxDailyBids) : undefined,
      allowLiveBidding: formState.allowLiveBidding,
      allowPreBidding: formState.allowPreBidding,
      canSeeAuctionName: formState.canSeeAuctionName,
      canSeeSellerName: formState.canSeeSellerName,
      canSeeExactFees: formState.canSeeExactFees,
      canSeeMaxBid: formState.canSeeMaxBid,
      canSeeUnscheduledVehicles: formState.canSeeUnscheduledVehicles,
      notes: formState.notes.trim() || undefined,
    });

    setVersion((current) => current + 1);
    await refresh();
  };

  const renderToggle = (key: keyof Pick<PolicyFormState, 'allowLiveBidding' | 'allowPreBidding' | 'canSeeAuctionName' | 'canSeeSellerName' | 'canSeeExactFees' | 'canSeeMaxBid' | 'canSeeUnscheduledVehicles'>, label: string) => (
    <TouchableOpacity
      key={key}
      style={[styles.toggleChip, formState[key] ? styles.toggleChipActive : null]}
      onPress={() => setFormState((current) => ({ ...current, [key]: !current[key] }))}
    >
      <Text style={[styles.toggleTitle, formState[key] ? styles.toggleTitleActive : null]}>{label}</Text>
      <Text style={[styles.toggleValue, formState[key] ? styles.toggleValueActive : null]}>{formState[key] ? 'Enabled' : 'Restricted'}</Text>
    </TouchableOpacity>
  );

  if (user?.role !== 'customer') {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader title="Account" subtitle="Customer self-service controls are only available for customer logins." />
        <EmptyState icon="person-outline" message="No self-service account controls for this role." subtitle="Use a customer login to manage mobile bidding and visibility settings." />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader title="Account" subtitle="Manage your bidding controls and recent account activity." />
        <ScreenLoadingState label="Loading account controls…" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader title="Account" subtitle="Manage your bidding controls and recent account activity." />
        <EmptyState icon="alert-circle-outline" message="Failed to load account controls." subtitle={error} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Self-service"
        title="Account"
        subtitle="Adjust what you can bid on, what details you can see, and review your recent workspace activity."
        statusText={policy ? `Policy updated ${new Date(policy.updatedAt).toLocaleDateString('en-US')}` : 'No policy saved yet'}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={policyFeed.refreshing || activityFeed.refreshing} onRefresh={() => { void refresh(); }} tintColor={Colors.highlightSoft} />}
      >
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Bid Controls</Text>
            <StatusBadge status={policy?.allowLiveBidding ? 'active' : 'pending'} label={policy?.allowLiveBidding ? 'Live Enabled' : 'Live Restricted'} />
          </View>

          <View style={styles.inputGrid}>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Bid Amount</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={formState.maxBidAmount} onChangeText={(value) => setFormState((current) => ({ ...current, maxBidAmount: value }))} placeholder="No limit" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Active Vehicles</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={formState.maxActiveVehicles} onChangeText={(value) => setFormState((current) => ({ ...current, maxActiveVehicles: value }))} placeholder="No limit" placeholderTextColor={Colors.textMuted} />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Daily Bids</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={formState.maxDailyBids} onChangeText={(value) => setFormState((current) => ({ ...current, maxDailyBids: value }))} placeholder="No limit" placeholderTextColor={Colors.textMuted} />
            </View>
          </View>

          <View style={styles.toggleGrid}>
            {renderToggle('allowLiveBidding', 'Allow Live Bidding')}
            {renderToggle('allowPreBidding', 'Allow Pre-Bidding')}
            {renderToggle('canSeeAuctionName', 'Show Auction Names')}
            {renderToggle('canSeeSellerName', 'Show Seller Names')}
            {renderToggle('canSeeExactFees', 'Show Exact Fees')}
            {renderToggle('canSeeMaxBid', 'Show Max Bids')}
            {renderToggle('canSeeUnscheduledVehicles', 'Show Unscheduled Lots')}
          </View>

          <View style={styles.inputWrap}>
            <Text style={styles.inputLabel}>Notes</Text>
            <TextInput
              style={[styles.input, styles.notesInput]}
              multiline
              value={formState.notes}
              onChangeText={(value) => setFormState((current) => ({ ...current, notes: value }))}
              placeholder="Add customer-side notes for your account rules"
              placeholderTextColor={Colors.textMuted}
            />
          </View>

          <TouchableOpacity style={styles.primaryButton} onPress={() => { void onSave(); }} disabled={savePolicy.loading}>
            <Text style={styles.primaryButtonText}>{savePolicy.loading ? 'Saving…' : 'Save My Policy'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Activity</Text>
          <View style={styles.activityList}>
            {activity.length === 0 ? (
              <EmptyState icon="time-outline" message="No recent activity" subtitle="Bids, invoices, payments, and policy updates will show here." />
            ) : activity.map((event) => (
              <View key={event.id} style={styles.activityCard}>
                <View style={styles.activityTopRow}>
                  <Text style={styles.activityTitle}>{event.title}</Text>
                  <Text style={styles.activityType}>{formatTypeLabel(event.type)}</Text>
                </View>
                {event.body ? <Text style={styles.activityBody}>{event.body}</Text> : null}
                <Text style={styles.activityTime}>{new Date(event.createdAt).toLocaleString('en-US')}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 100,
    gap: 14,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    padding: 16,
    gap: 14,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  inputGrid: {
    gap: 12,
  },
  inputWrap: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
  },
  notesInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  toggleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  toggleChip: {
    width: '48%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 12,
    gap: 4,
  },
  toggleChipActive: {
    borderColor: 'rgba(212,160,23,0.18)',
    backgroundColor: Colors.highlightSoftLight,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  toggleTitleActive: {
    color: Colors.highlightSoft,
  },
  toggleValue: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  toggleValueActive: {
    color: Colors.highlightSoft,
  },
  primaryButton: {
    borderRadius: 14,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryButtonText: {
    color: Colors.textInverse,
    fontSize: 15,
    fontWeight: '800',
  },
  activityList: {
    gap: 10,
  },
  activityCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 12,
    gap: 8,
  },
  activityTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  activityTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  activityType: {
    fontSize: 10,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  activityBody: {
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  activityTime: {
    fontSize: 11,
    color: Colors.textMuted,
  },
});