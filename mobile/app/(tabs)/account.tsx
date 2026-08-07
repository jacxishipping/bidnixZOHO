import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

import EmptyState from '@/components/EmptyState';
import { ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import StatusBadge from '@/components/StatusBadge';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import { useGet, useGetOne, useMutation } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type CurrentUserProfile = {
  user: {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'dealer' | 'broker' | 'customer';
    emailVerifiedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  dealerProfile: {
    ownedDealers: {
      id: string;
      name: string;
      createdAt: string;
      updatedAt: string;
    }[];
  } | null;
  brokerProfile: {
    id: string;
    brokerCode: string;
    createdAt: string;
    updatedAt: string;
    dealer: {
      id: string;
      name: string;
    };
  } | null;
  customerProfile: {
    id: string;
    customerCode: string | null;
    createdAt: string;
    updatedAt: string;
    dealer: {
      id: string;
      name: string;
    };
  } | null;
};

type UpdateProfilePayload = {
  name?: string;
  email?: string;
  currentPassword?: string;
  newPassword?: string;
  ownedDealers?: {
    id: string;
    name: string;
  }[];
};

type ProfileFormState = {
  name: string;
  email: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  ownedDealers: {
    id: string;
    name: string;
  }[];
};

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

type CustomerInvoiceRecord = {
  id: string;
  total: number | string;
  status: string;
  issuedAt: string | null;
  createdAt: string;
};

type CustomerPaymentRecord = {
  id: string;
  amount: number | string;
  status: string;
  receivedAt: string | null;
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

const defaultProfileForm: ProfileFormState = {
  name: '',
  email: '',
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
  ownedDealers: [],
};

function formatTypeLabel(type: string) {
  return type.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatRoleLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatCurrency(value: number) {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function mapProfileToForm(profile: CurrentUserProfile): ProfileFormState {
  return {
    name: profile.user.name,
    email: profile.user.email,
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    ownedDealers:
      profile.dealerProfile?.ownedDealers.map((dealer) => ({ id: dealer.id, name: dealer.name })) ??
      [],
  };
}

function getProfileSubtitle(profile: CurrentUserProfile | null) {
  if (!profile) {
    return 'Manage your account details and workspace access.';
  }

  if (profile.user.role === 'dealer') {
    return 'Keep your dealer account details and owned dealership names aligned with the web app.';
  }

  if (profile.user.role === 'broker') {
    return 'Review your broker assignment and keep your account details aligned with the web app.';
  }

  return 'Manage your customer profile, bidding controls, and recent activity across mobile and web.';
}

function CustomerAccountScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const profileFeed = useGetOne<CurrentUserProfile>('/profile');
  const policyFeed = useGet<CustomerPolicy>('/customer-policies', { pageSize: 1 });
  const activityFeed = useGet<ActivityEvent>('/activity', { pageSize: 12 });
  const invoicesFeed = useGet<CustomerInvoiceRecord>('/invoices/my', { pageSize: 5 });
  const paymentsFeed = useGet<CustomerPaymentRecord>('/payments/my', { pageSize: 5 });
  const saveProfile = useMutation<CurrentUserProfile, UpdateProfilePayload>('patch', '/profile');
  const savePolicy = useMutation<CustomerPolicy, PolicyPayload>('post', '/customer-policies');
  const [formState, setFormState] = useState<PolicyFormState>(defaultPolicyForm);
  const [profileForm, setProfileForm] = useState<ProfileFormState>(defaultProfileForm);
  const [version, setVersion] = useState(0);

  const profile = profileFeed.data;
  const policy = policyFeed.data?.data?.[0] ?? null;
  const activity = activityFeed.data?.data ?? [];
  const invoices = useMemo(() => invoicesFeed.data?.data ?? [], [invoicesFeed.data]);
  const payments = useMemo(() => paymentsFeed.data?.data ?? [], [paymentsFeed.data]);
  const loading =
    profileFeed.initialLoading || policyFeed.initialLoading || activityFeed.initialLoading;
  const error = profileFeed.error ?? policyFeed.error ?? activityFeed.error;

  const unpaidInvoices = useMemo(
    () => invoices.filter((invoice) => !['paid', 'cancelled'].includes(invoice.status)),
    [invoices],
  );

  const postedPayments = useMemo(
    () => payments.filter((payment) => payment.status === 'posted'),
    [payments],
  );

  const currentBalance = useMemo(
    () => unpaidInvoices.reduce((sum, invoice) => sum + Number(invoice.total), 0),
    [unpaidInvoices],
  );

  const postedFunds = useMemo(
    () => postedPayments.reduce((sum, payment) => sum + Number(payment.amount), 0),
    [postedPayments],
  );

  const financeError = invoicesFeed.error ?? paymentsFeed.error;

  useEffect(() => {
    if (!profile) {
      setProfileForm(defaultProfileForm);
      return;
    }

    setProfileForm(mapProfileToForm(profile));
  }, [profile]);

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
    await Promise.all([
      profileFeed.refresh(),
      policyFeed.refresh(),
      activityFeed.refresh(),
      invoicesFeed.refresh(),
      paymentsFeed.refresh(),
    ]);
  };

  const onSaveProfile = async () => {
    if (!profile) {
      return;
    }

    if (profileForm.newPassword && profileForm.newPassword !== profileForm.confirmPassword) {
      Alert.alert('Validation', 'New password and confirmation do not match.');
      return;
    }

    const payload: UpdateProfilePayload = {};
    const trimmedName = profileForm.name.trim();
    const normalizedEmail = profileForm.email.trim().toLowerCase();

    if (trimmedName && trimmedName !== profile.user.name) {
      payload.name = trimmedName;
    }

    if (normalizedEmail && normalizedEmail !== profile.user.email) {
      payload.email = normalizedEmail;
    }

    if (profileForm.newPassword) {
      payload.currentPassword = profileForm.currentPassword;
      payload.newPassword = profileForm.newPassword;
    }

    if (Object.keys(payload).length === 0) {
      Alert.alert('No changes', 'Your profile already matches the saved values.');
      return;
    }

    try {
      const updated = await saveProfile.mutate(payload);
      setProfileForm(mapProfileToForm(updated));
      setUser({
        id: updated.user.id,
        name: updated.user.name,
        email: updated.user.email,
        role: updated.user.role,
      });
      await refresh();

      if (payload.newPassword) {
        Alert.alert('Password updated', 'Please sign in again to continue using the mobile app.');
        await logout();
        return;
      }

      Alert.alert(
        'Profile updated',
        payload.email
          ? 'Check your inbox to verify the updated email address.'
          : 'Your profile changes were saved.',
      );
    } catch (saveError: any) {
      Alert.alert('Save failed', saveError?.message ?? 'Profile changes could not be saved.');
    }
  };

  const onSave = async () => {
    await savePolicy.mutate({
      maxBidAmount: formState.maxBidAmount ? Number(formState.maxBidAmount) : undefined,
      maxActiveVehicles: formState.maxActiveVehicles
        ? Number(formState.maxActiveVehicles)
        : undefined,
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

  const renderToggle = (
    key: keyof Pick<
      PolicyFormState,
      | 'allowLiveBidding'
      | 'allowPreBidding'
      | 'canSeeAuctionName'
      | 'canSeeSellerName'
      | 'canSeeExactFees'
      | 'canSeeMaxBid'
      | 'canSeeUnscheduledVehicles'
    >,
    label: string,
  ) => (
    <TouchableOpacity
      key={key}
      style={[styles.toggleChip, formState[key] ? styles.toggleChipActive : null]}
      onPress={() => setFormState((current) => ({ ...current, [key]: !current[key] }))}
    >
      <Text style={[styles.toggleTitle, formState[key] ? styles.toggleTitleActive : null]}>
        {label}
      </Text>
      <Text style={[styles.toggleValue, formState[key] ? styles.toggleValueActive : null]}>
        {formState[key] ? 'Enabled' : 'Restricted'}
      </Text>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader title="Profile" subtitle="Loading your workspace settings…" />
        <ScreenLoadingState label="Loading account controls…" />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Profile"
          subtitle="Manage your account details and workspace access."
        />
        <EmptyState
          icon="alert-circle-outline"
          message="Failed to load account controls."
          subtitle={error}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Workspace profile"
        title="Profile"
        subtitle={getProfileSubtitle(profile ?? null)}
        statusText={profile?.user.emailVerifiedAt ? 'Email verified' : 'Email verification pending'}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={
              policyFeed.refreshing ||
              activityFeed.refreshing ||
              invoicesFeed.refreshing ||
              paymentsFeed.refreshing
            }
            onRefresh={() => {
              void refresh();
            }}
            tintColor={Colors.highlightSoft}
          />
        }
      >
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Profile Details</Text>
            <StatusBadge
              tone={profile?.user.emailVerifiedAt ? 'success' : 'warning'}
              label={profile?.user.emailVerifiedAt ? 'Verified' : 'Verify Email'}
            />
          </View>

          <View style={styles.inputGrid}>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Full Name</Text>
              <TextInput
                style={styles.input}
                value={profileForm.name}
                onChangeText={(value) => setProfileForm((current) => ({ ...current, name: value }))}
                placeholder="Your full name"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Email Address</Text>
              <TextInput
                style={styles.input}
                value={profileForm.email}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, email: value }))
                }
                placeholder="you@example.com"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Current Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.currentPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, currentPassword: value }))
                }
                placeholder="Required for password change"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>New Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.newPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, newPassword: value }))
                }
                placeholder="Leave blank to keep current"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Confirm Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.confirmPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, confirmPassword: value }))
                }
                placeholder="Confirm new password"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
          </View>

          <View style={styles.summaryGrid}>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Role</Text>
              <Text style={styles.summaryValue}>
                {profile ? formatRoleLabel(profile.user.role) : 'Customer'}
              </Text>
            </View>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Dealer</Text>
              <Text style={styles.summaryValue}>
                {profile?.customerProfile?.dealer.name ?? 'Unassigned'}
              </Text>
            </View>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Customer Code</Text>
              <Text style={styles.summaryValue}>
                {profile?.customerProfile?.customerCode ?? 'Unavailable'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              void onSaveProfile();
            }}
            disabled={saveProfile.loading}
          >
            <Text style={styles.primaryButtonText}>
              {saveProfile.loading ? 'Saving…' : 'Save Profile'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Bid Controls</Text>
            <StatusBadge
              status={policy?.allowLiveBidding ? 'active' : 'pending'}
              label={policy?.allowLiveBidding ? 'Live Enabled' : 'Live Restricted'}
            />
          </View>

          <View style={styles.inputGrid}>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Bid Amount</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={formState.maxBidAmount}
                onChangeText={(value) =>
                  setFormState((current) => ({ ...current, maxBidAmount: value }))
                }
                placeholder="No limit"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Active Vehicles</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={formState.maxActiveVehicles}
                onChangeText={(value) =>
                  setFormState((current) => ({ ...current, maxActiveVehicles: value }))
                }
                placeholder="No limit"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Max Daily Bids</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={formState.maxDailyBids}
                onChangeText={(value) =>
                  setFormState((current) => ({ ...current, maxDailyBids: value }))
                }
                placeholder="No limit"
                placeholderTextColor={Colors.textMuted}
              />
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

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              void onSave();
            }}
            disabled={savePolicy.loading}
          >
            <Text style={styles.primaryButtonText}>
              {savePolicy.loading ? 'Saving…' : 'Save My Policy'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Finance Snapshot</Text>
            <StatusBadge
              tone={currentBalance > 0 ? 'warning' : 'success'}
              label={currentBalance > 0 ? 'Balance Open' : 'Settled'}
            />
          </View>

          <View style={styles.summaryGrid}>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Open Balance</Text>
              <Text style={styles.summaryValue}>{formatCurrency(currentBalance)}</Text>
            </View>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Open Invoices</Text>
              <Text style={styles.summaryValue}>{String(unpaidInvoices.length)}</Text>
            </View>
            <View style={styles.summaryChip}>
              <Text style={styles.summaryLabel}>Posted Funds</Text>
              <Text style={styles.summaryValue}>{formatCurrency(postedFunds)}</Text>
            </View>
          </View>

          {financeError ? (
            <Text style={styles.helperText}>{financeError}</Text>
          ) : (
            <Text style={styles.helperText}>
              Review unpaid invoices, posted funds, and settlement history without leaving the
              profile workspace.
            </Text>
          )}

          <View style={styles.buttonRow}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => router.push('/(tabs)/invoices?tab=unpaid')}
            >
              <Text style={styles.secondaryButtonText}>Open Invoices</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => router.push('/(tabs)/invoices?tab=history')}
            >
              <Text style={styles.secondaryButtonText}>Payment History</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Activity</Text>
          <View style={styles.activityList}>
            {activity.length === 0 ? (
              <EmptyState
                icon="time-outline"
                message="No recent activity"
                subtitle="Bids, invoices, payments, and policy updates will show here."
              />
            ) : (
              activity.map((event) => (
                <View key={event.id} style={styles.activityCard}>
                  <View style={styles.activityTopRow}>
                    <Text style={styles.activityTitle}>{event.title}</Text>
                    <Text style={styles.activityType}>{formatTypeLabel(event.type)}</Text>
                  </View>
                  {event.body ? <Text style={styles.activityBody}>{event.body}</Text> : null}
                  <Text style={styles.activityTime}>
                    {new Date(event.createdAt).toLocaleString('en-US')}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function RoleProfileScreen() {
  const insets = useSafeAreaInsets();
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const profileFeed = useGetOne<CurrentUserProfile>('/profile');
  const activityFeed = useGet<ActivityEvent>('/activity', { pageSize: 12 });
  const saveProfile = useMutation<CurrentUserProfile, UpdateProfilePayload>('patch', '/profile');
  const [profileForm, setProfileForm] = useState<ProfileFormState>(defaultProfileForm);

  const profile = profileFeed.data;
  const activity = activityFeed.data?.data ?? [];
  const loading = profileFeed.initialLoading || activityFeed.initialLoading;
  const error = profileFeed.error ?? activityFeed.error;

  useEffect(() => {
    if (!profile) {
      setProfileForm(defaultProfileForm);
      return;
    }

    setProfileForm(mapProfileToForm(profile));
  }, [profile]);

  const refresh = async () => {
    await Promise.all([profileFeed.refresh(), activityFeed.refresh()]);
  };

  const summaryItems = useMemo(() => {
    if (!profile) {
      return [] as { label: string; value: string }[];
    }

    if (profile.user.role === 'dealer') {
      return [
        { label: 'Role', value: formatRoleLabel(profile.user.role) },
        { label: 'Dealerships', value: String(profile.dealerProfile?.ownedDealers.length ?? 0) },
        {
          label: 'Member Since',
          value: new Date(profile.user.createdAt).toLocaleDateString('en-US'),
        },
      ];
    }

    return [
      { label: 'Role', value: formatRoleLabel(profile.user.role) },
      { label: 'Dealer', value: profile.brokerProfile?.dealer.name ?? 'Unassigned' },
      { label: 'Broker Code', value: profile.brokerProfile?.brokerCode ?? 'Unavailable' },
    ];
  }, [profile]);

  const onSaveProfile = async () => {
    if (!profile) {
      return;
    }

    if (profileForm.newPassword && profileForm.newPassword !== profileForm.confirmPassword) {
      Alert.alert('Validation', 'New password and confirmation do not match.');
      return;
    }

    const payload: UpdateProfilePayload = {};
    const trimmedName = profileForm.name.trim();
    const normalizedEmail = profileForm.email.trim().toLowerCase();

    if (trimmedName && trimmedName !== profile.user.name) {
      payload.name = trimmedName;
    }

    if (normalizedEmail && normalizedEmail !== profile.user.email) {
      payload.email = normalizedEmail;
    }

    if (profileForm.newPassword) {
      payload.currentPassword = profileForm.currentPassword;
      payload.newPassword = profileForm.newPassword;
    }

    const changedDealers = profileForm.ownedDealers.filter((dealer) => {
      const currentDealer = profile.dealerProfile?.ownedDealers.find(
        (entry) => entry.id === dealer.id,
      );
      return currentDealer && currentDealer.name !== dealer.name.trim();
    });

    if (changedDealers.length > 0) {
      payload.ownedDealers = changedDealers.map((dealer) => ({
        id: dealer.id,
        name: dealer.name.trim(),
      }));
    }

    if (Object.keys(payload).length === 0) {
      Alert.alert('No changes', 'Your profile already matches the saved values.');
      return;
    }

    try {
      const updated = await saveProfile.mutate(payload);
      setProfileForm(mapProfileToForm(updated));
      setUser({
        id: updated.user.id,
        name: updated.user.name,
        email: updated.user.email,
        role: updated.user.role,
      });
      await refresh();

      if (payload.newPassword) {
        Alert.alert('Password updated', 'Please sign in again to continue using the mobile app.');
        await logout();
        return;
      }

      Alert.alert(
        'Profile updated',
        payload.email
          ? 'Check your inbox to verify the updated email address.'
          : 'Your profile changes were saved.',
      );
    } catch (saveError: any) {
      Alert.alert('Save failed', saveError?.message ?? 'Profile changes could not be saved.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader title="Account" subtitle="Loading your workspace settings…" />
        <ScreenLoadingState label="Loading account details…" />
      </View>
    );
  }

  if (error || !profile) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          title="Account"
          subtitle="Manage your account details and workspace access."
        />
        <EmptyState
          icon="alert-circle-outline"
          message="Failed to load account details."
          subtitle={error ?? 'Profile unavailable.'}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <MobileHeader
        eyebrow="Workspace profile"
        title="Account"
        subtitle={getProfileSubtitle(profile)}
        statusText={profile.user.emailVerifiedAt ? 'Email verified' : 'Email verification pending'}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={profileFeed.refreshing || activityFeed.refreshing}
            onRefresh={() => {
              void refresh();
            }}
            tintColor={Colors.highlightSoft}
          />
        }
      >
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>Profile Details</Text>
            <StatusBadge
              tone={profile.user.emailVerifiedAt ? 'success' : 'warning'}
              label={profile.user.emailVerifiedAt ? 'Verified' : 'Verify Email'}
            />
          </View>

          <View style={styles.inputGrid}>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Full Name</Text>
              <TextInput
                style={styles.input}
                value={profileForm.name}
                onChangeText={(value) => setProfileForm((current) => ({ ...current, name: value }))}
                placeholder="Your full name"
                placeholderTextColor={Colors.textMuted}
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Email Address</Text>
              <TextInput
                style={styles.input}
                value={profileForm.email}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, email: value }))
                }
                placeholder="you@example.com"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Current Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.currentPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, currentPassword: value }))
                }
                placeholder="Required for password change"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>New Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.newPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, newPassword: value }))
                }
                placeholder="Leave blank to keep current"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
            <View style={styles.inputWrap}>
              <Text style={styles.inputLabel}>Confirm Password</Text>
              <TextInput
                style={styles.input}
                value={profileForm.confirmPassword}
                onChangeText={(value) =>
                  setProfileForm((current) => ({ ...current, confirmPassword: value }))
                }
                placeholder="Confirm new password"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
              />
            </View>
          </View>

          <View style={styles.summaryGrid}>
            {summaryItems.map((item) => (
              <View key={item.label} style={styles.summaryChip}>
                <Text style={styles.summaryLabel}>{item.label}</Text>
                <Text style={styles.summaryValue}>{item.value}</Text>
              </View>
            ))}
          </View>

          {profileForm.ownedDealers.length > 0 ? (
            <View style={styles.subsection}>
              <Text style={styles.cardTitle}>Owned Dealerships</Text>
              {profileForm.ownedDealers.map((dealer, index) => (
                <View key={dealer.id} style={styles.inputWrap}>
                  <Text style={styles.inputLabel}>Dealership {index + 1}</Text>
                  <TextInput
                    style={styles.input}
                    value={dealer.name}
                    onChangeText={(value) =>
                      setProfileForm((current) => ({
                        ...current,
                        ownedDealers: current.ownedDealers.map((entry) =>
                          entry.id === dealer.id ? { ...entry, name: value } : entry,
                        ),
                      }))
                    }
                    placeholder="Dealership name"
                    placeholderTextColor={Colors.textMuted}
                  />
                </View>
              ))}
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              void onSaveProfile();
            }}
            disabled={saveProfile.loading}
          >
            <Text style={styles.primaryButtonText}>
              {saveProfile.loading ? 'Saving…' : 'Save Profile'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Activity</Text>
          <View style={styles.activityList}>
            {activity.length === 0 ? (
              <EmptyState
                icon="time-outline"
                message="No recent activity"
                subtitle="Bids, invoices, payments, and profile updates will show here."
              />
            ) : (
              activity.map((event) => (
                <View key={event.id} style={styles.activityCard}>
                  <View style={styles.activityTopRow}>
                    <Text style={styles.activityTitle}>{event.title}</Text>
                    <Text style={styles.activityType}>{formatTypeLabel(event.type)}</Text>
                  </View>
                  {event.body ? <Text style={styles.activityBody}>{event.body}</Text> : null}
                  <Text style={styles.activityTime}>
                    {new Date(event.createdAt).toLocaleString('en-US')}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export default function AccountScreen() {
  const user = useAuthStore((state) => state.user);

  if (user?.role === 'customer') {
    return <CustomerAccountScreen />;
  }

  return <RoleProfileScreen />;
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
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    padding: Spacing.cardPadding,
    gap: 14,
    ...Shadows.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  cardTitle: {
    ...Typography.h4,
    fontSize: 17,
    color: Colors.slate,
  },
  subsection: {
    gap: 10,
  },
  inputGrid: {
    gap: 12,
  },
  inputWrap: {
    gap: 6,
  },
  inputLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  input: {
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    color: Colors.slate,
    paddingHorizontal: 12,
    paddingVertical: 14,
    fontSize: 15,
  },
  notesInput: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  summaryChip: {
    minWidth: '30%',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  summaryLabel: {
    ...Typography.eyebrow,
    color: Colors.textMuted,
  },
  summaryValue: {
    ...Typography.h5,
    color: Colors.slate,
    fontWeight: '600',
  },
  toggleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  toggleChip: {
    width: '48%',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 4,
  },
  toggleChipActive: {
    borderColor: 'rgba(212,160,23,0.18)',
    backgroundColor: Colors.highlightSoftLight,
  },
  toggleTitle: {
    ...Typography.label,
    fontSize: 13,
    color: Colors.slate,
  },
  toggleTitleActive: {
    color: Colors.highlightSoft,
  },
  toggleValue: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  toggleValueActive: {
    color: Colors.highlightSoft,
  },
  primaryButton: {
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: Spacing.btnH,
  },
  primaryButtonText: {
    ...Typography.h5,
    fontSize: 15,
    color: Colors.textInverse,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    minWidth: '48%',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: Spacing.btnH,
    paddingHorizontal: 14,
  },
  secondaryButtonText: {
    ...Typography.label,
    color: Colors.slate,
    textAlign: 'center',
  },
  helperText: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  activityList: {
    gap: 10,
  },
  activityCard: {
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 8,
  },
  activityTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  activityTitle: {
    ...Typography.h5,
    flex: 1,
    color: Colors.slate,
  },
  activityType: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  activityBody: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  activityTime: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
});
