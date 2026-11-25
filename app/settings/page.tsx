'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Bell,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Play,
  Trash2,
  Users,
  KeyRound,
  Shield,
  Pencil,
  UserPlus,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/toast-provider';
import {
  AccountSetupProgress,
  AccountSetupStatus,
} from '@/components/auction-accounts/account-setup-progress';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, get, patch as patchRequest, post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { getTotalPages, PaginatedResponse } from '@/lib/pagination';
import type { AppRole } from '@/shared/types';

type SettingsTab = 'users' | 'auction-accounts' | 'notifications';

const DEFAULT_PAGE_SIZE = 8;

type AuctionPlatform = 'copart' | 'iaai';

type Dealer = {
  id: string;
  name: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
};

type PersistedCopartRunDetails = {
  platform: 'copart';
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  currentUrl: string;
  checkedAt: string;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh';
  greeting?: string | null;
  selectorHits?: Array<{ selector: string; value: string }>;
  modules?: Array<{ key: string; label: string; url: string | null; available: boolean }>;
  dashboardCounters?: Array<{ label: string; value: string; url: string | null }>;
  visibleSections?: string[];
  pageSnapshots?: Array<{
    key: string;
    label: string;
    url: string;
    headers: string[];
    rows: Array<{
      values: Record<string, string>;
      primaryUrl: string | null;
      imageUrl?: string | null;
      normalized?: Record<string, string | number | string[] | null>;
    }>;
    rowCount: number;
    emptyMessage: string | null;
  }>;
  syncSummary?: {
    synced: boolean;
    dealerId: string;
    brokerId: string | null;
    customerId: string | null;
    brokerCode?: string | null;
    customerCode?: string | null;
    vehiclesCreated: number;
    vehiclesUpdated: number;
    bidsCreated: number;
    bidsSkipped: number;
    skippedRows: number;
    warnings: string[];
  };
};

type AuctionAccount = {
  id: string;
  dealerId: string;
  platform: AuctionPlatform;
  email: string;
  isDefault: boolean;
  status: string;
  lastRunStatus: string | null;
  lastExtractedValue: string | null;
  lastRunDetails: PersistedCopartRunDetails | null;
  lastSessionExpiresAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type CopartRunResult = {
  accountId: string;
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  lastRunStatus: string;
  details: PersistedCopartRunDetails;
};

const runToneMap: Record<string, 'success' | 'danger' | 'warning' | 'muted'> = {
  success: 'success',
  failed: 'danger',
  running: 'warning',
  'not-run': 'muted',
};

type CreateAuctionAccountPayload = {
  dealerId: string;
  platform: AuctionPlatform;
  email: string;
  password: string;
  status: 'active' | 'inactive' | 'suspended';
};

const defaultFormState: CreateAuctionAccountPayload = {
  dealerId: '',
  platform: 'copart',
  email: '',
  password: '',
  status: 'active',
};

type NotificationPreferences = {
  bidEvents: boolean;
  saleChanges: boolean;
  approvalRequests: boolean;
  paymentDue: boolean;
  syncFailures: boolean;
};

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs));

export default function SettingsPage() {
  const { showToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);
  const [activeTab, setActiveTab] = useState<SettingsTab>('auction-accounts');
  const [formState, setFormState] = useState<CreateAuctionAccountPayload>(defaultFormState);
  const [selectedDealerId, setSelectedDealerId] = useState('');
  const [accounts, setAccounts] = useState<AuctionAccount[]>([]);
  const [runResults, setRunResults] = useState<Record<string, CopartRunResult>>({});
  const [submitting, setSubmitting] = useState(false);
  const [accountSetupProgress, setAccountSetupProgress] = useState<{
    status: AccountSetupStatus;
    platform: AuctionPlatform;
    email: string;
    dealerName: string | null;
    message: string;
  } | null>(null);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const { data: notificationPreferences, error: notificationPreferencesError } =
    useGet<NotificationPreferences>('/notifications/preferences');
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [accountsPage, setAccountsPage] = useState(1);
  const [accountsPageSize, setAccountsPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [accountsTotal, setAccountsTotal] = useState(0);

  // User management state
  type UserEntry = {
    id: string;
    name: string;
    email: string;
    role: AppRole;
    emailVerifiedAt: string | null;
    createdAt: string;
    activeSessionCount: number;
    lastSessionAt: string | null;
  };
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | AppRole>('all');
  const [userSearch, setUserSearch] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [users, setUsers] = useState<UserEntry[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [createUserForm, setCreateUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'dealer' as AppRole,
  });
  const [creatingUser, setCreatingUser] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserEntry | null>(null);
  const [userEditForm, setUserEditForm] = useState({
    name: '',
    email: '',
    role: 'customer' as AppRole,
    password: '',
  });
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const usersOffset = (usersPage - 1) * usersPageSize;
  const usersParams = new URLSearchParams({
    limit: String(usersPageSize),
    offset: String(usersOffset),
  });
  if (userRoleFilter !== 'all') usersParams.set('role', userRoleFilter);
  if (userSearch.trim()) usersParams.set('search', userSearch.trim());
  const {
    data: usersResponse,
    loading: usersLoading,
    error: usersError,
  } = useGet<PaginatedResponse<UserEntry>>(
    activeTab === 'users' ? `/users?${usersParams.toString()}` : null,
  );

  useEffect(() => {
    if (usersResponse) {
      setUsers(usersResponse.data ?? []);
      setUsersTotal(usersResponse.total);
    }
  }, [usersResponse]);

  const usersTotalPages = getTotalPages(usersTotal, usersPageSize);

  const onCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingUser(true);
    try {
      const created = await post<UserEntry, typeof createUserForm>('/users', createUserForm);
      setUsers((prev) => [created, ...prev]);
      setUsersTotal((prev) => prev + 1);
      setCreateUserForm({ name: '', email: '', password: '', role: 'dealer' });
      showToast({
        title: 'User created',
        description: `${created.name} added as ${created.role}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create user.';
      showToast({ title: 'Create user failed', description: msg, variant: 'error' });
    } finally {
      setCreatingUser(false);
    }
  };

  const onDeleteUser = async (userId: string) => {
    setDeletingUserId(userId);
    try {
      await deleteRequest<{ message: string }>(`/users/${userId}`);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setUsersTotal((prev) => prev - 1);
      showToast({ title: 'User deleted', variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete user.';
      showToast({ title: 'Delete failed', description: msg, variant: 'error' });
    } finally {
      setDeletingUserId(null);
    }
  };

  const onVerifyUser = async (userId: string) => {
    setVerifyingUserId(userId);
    try {
      const verifiedUser = await patchRequest<UserEntry, Record<string, never>>(
        `/users/${userId}/verify`,
        {},
      );
      setUsers((prev) =>
        prev.map((user) => (user.id === userId ? { ...user, ...verifiedUser } : user)),
      );
      showToast({
        title: 'Account verified',
        description: `${verifiedUser.name} can now sign in with email and password.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify user.';
      showToast({ title: 'Verify failed', description: msg, variant: 'error' });
    } finally {
      setVerifyingUserId(null);
    }
  };

  const openUserEditor = (user: UserEntry) => {
    setEditingUser(user);
    setUserEditForm({ name: user.name, email: user.email, role: user.role, password: '' });
  };

  const onUpdateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingUser) return;

    setSavingUserId(editingUser.id);
    try {
      const updatedUser = await patchRequest<UserEntry, typeof userEditForm>(
        `/users/${editingUser.id}`,
        userEditForm,
      );
      setUsers((previous) =>
        previous.map((user) => (user.id === updatedUser.id ? { ...user, ...updatedUser } : user)),
      );
      setEditingUser(null);
      showToast({
        title: 'User updated',
        description:
          userEditForm.email.trim().toLowerCase() !== editingUser.email.toLowerCase()
            ? 'Profile updated. A verification email was sent to the new address.'
            : userEditForm.password
              ? 'Profile updated and active sessions revoked.'
              : 'Profile updated.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update user.';
      showToast({ title: 'Update failed', description: msg, variant: 'error' });
    } finally {
      setSavingUserId(null);
    }
  };

  const {
    data: dealersResponse,
    loading: dealersLoading,
    error: dealersError,
  } = useGet<PaginatedResponse<Dealer>>('/dealers?limit=100&offset=0');
  const accountsOffset = (accountsPage - 1) * accountsPageSize;
  const accountsUrl = selectedDealerId
    ? `/auction-accounts?dealerId=${selectedDealerId}&limit=${accountsPageSize}&offset=${accountsOffset}`
    : `/auction-accounts?limit=${accountsPageSize}&offset=${accountsOffset}`;
  const {
    data: accountsResponse,
    loading: accountsLoading,
    error: accountsError,
  } = useGet<PaginatedResponse<AuctionAccount>>(accountsUrl);

  const visibleDealers = useMemo(() => {
    const dealers = dealersResponse?.data ?? [];

    if (currentUser?.role === 'dealer') {
      return dealers.filter((dealer) => dealer.owner.id === currentUser.id);
    }

    return dealers;
  }, [currentUser?.id, currentUser?.role, dealersResponse]);

  useEffect(() => {
    setAccountsPage(1);
  }, [selectedDealerId]);

  useEffect(() => {
    if (!visibleDealers.length) {
      return;
    }

    setSelectedDealerId((currentValue) => {
      if (currentValue && visibleDealers.some((dealer) => dealer.id === currentValue)) {
        return currentValue;
      }

      return visibleDealers[0].id;
    });
  }, [visibleDealers]);

  useEffect(() => {
    setFormState((prev) => {
      const nextDealerId =
        prev.dealerId && visibleDealers.some((dealer) => dealer.id === prev.dealerId)
          ? prev.dealerId
          : selectedDealerId;

      if (nextDealerId === prev.dealerId) {
        return prev;
      }

      return { ...prev, dealerId: nextDealerId };
    });
  }, [selectedDealerId, visibleDealers]);

  useEffect(() => {
    if (dealersError) {
      showToast({ title: 'Unable to load dealers', description: dealersError, variant: 'error' });
    }
  }, [dealersError, showToast]);

  useEffect(() => {
    if (accountsError) {
      showToast({
        title: 'Unable to load auction accounts',
        description: accountsError,
        variant: 'error',
      });
    }
  }, [accountsError, showToast]);

  useEffect(() => {
    setAccounts(accountsResponse?.data ?? []);
    if (accountsResponse) {
      setAccountsTotal(accountsResponse.total);
    }
  }, [accountsResponse]);

  const totalPages = getTotalPages(accountsTotal, accountsPageSize);

  const selectedDealer = visibleDealers.find((dealer) => dealer.id === selectedDealerId) ?? null;

  const refreshAccounts = async () => {
    const refreshed = await get<PaginatedResponse<AuctionAccount>>(accountsUrl);
    setAccounts(refreshed.data ?? []);
    setAccountsTotal(refreshed.total);
  };

  const waitForCopartSessionReadiness = async (accountId: string) => {
    const timeoutAt = Date.now() + 3 * 60 * 1000;

    while (Date.now() < timeoutAt) {
      const setup = await get<{
        setupStatus: 'pending' | 'running' | 'succeeded' | 'failed';
        setupLastError: string | null;
      }>(`/auction-accounts/${accountId}/setup-status`);

      if (setup.setupStatus === 'failed') {
        throw new Error(
          setup.setupLastError ??
            'Copart verification failed. Confirm the account credentials and complete any Copart verification requirements before retrying.',
        );
      }

      if (setup.setupStatus === 'succeeded') {
        return;
      }

      await wait(4000);
    }

    throw new Error(
      'Timed out waiting for Copart session token/cookies. The account is created, but sync is still in progress.',
    );
  };

  const onCreateAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);

    const submittedState = { ...formState, email: formState.email.trim().toLowerCase() };
    const submittedDealerName =
      visibleDealers.find((dealer) => dealer.id === submittedState.dealerId)?.name ?? null;
    setAccountSetupProgress({
      status: 'saving',
      platform: submittedState.platform,
      email: submittedState.email,
      dealerName: submittedDealerName,
      message: 'Saving encrypted credentials and creating the auction account.',
    });

    try {
      const createdAccount = await post<AuctionAccount, CreateAuctionAccountPayload>(
        '/auction-accounts',
        submittedState,
      );
      setAccounts((prev) => [createdAccount, ...prev]);
      setAccountsTotal((prev) => prev + 1);

      if (submittedState.platform === 'copart') {
        setAccountSetupProgress({
          status: 'saving',
          platform: submittedState.platform,
          email: submittedState.email,
          dealerName: submittedDealerName,
          message:
            'Account created. Waiting for Copart verification to finish and store session token/cookies.',
        });

        await waitForCopartSessionReadiness(createdAccount.id);
        await refreshAccounts();
      }

      setFormState((prev) => ({
        ...defaultFormState,
        dealerId: prev.dealerId,
        platform: prev.platform,
      }));

      setAccountSetupProgress({
        status: 'saved',
        platform: submittedState.platform,
        email: submittedState.email,
        dealerName: submittedDealerName,
        message:
          submittedState.platform === 'copart'
            ? 'Copart verification completed. Session token/cookies and account health are now stored.'
            : 'Account saved. It is ready to manage from the stored account list.',
      });
      showToast({
        title: 'Auction account added',
        description:
          submittedState.platform === 'copart'
            ? 'Copart verification completed and session details are available.'
            : 'Stored credentials are ready to use.',
        variant: 'success',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create auction account.';
      setAccountSetupProgress({
        status: 'failed',
        platform: submittedState.platform,
        email: submittedState.email,
        dealerName: submittedDealerName,
        message,
      });
      showToast({ title: 'Create failed', description: message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const onDeleteAccount = async (accountId: string) => {
    setDeletingId(accountId);

    try {
      await deleteRequest<{ message: string }>(`/auction-accounts/${accountId}`);
      await refreshAccounts();
      setRunResults((prev) => {
        const next = { ...prev };
        delete next[accountId];
        return next;
      });
      showToast({ title: 'Auction account removed', variant: 'success' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to delete auction account.';
      showToast({ title: 'Delete failed', description: message, variant: 'error' });
    } finally {
      setDeletingId(null);
    }
  };

  const onSetDefaultAccount = async (accountId: string) => {
    setDefaultingId(accountId);

    try {
      await patchRequest<AuctionAccount, { isDefault: boolean }>(`/auction-accounts/${accountId}`, {
        isDefault: true,
      });
      await refreshAccounts();
      showToast({
        title: 'Default auction account updated',
        description: 'Vehicle sync and related auction data will use this account by default.',
        variant: 'success',
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to update the default auction account.';
      showToast({ title: 'Default change failed', description: message, variant: 'error' });
    } finally {
      setDefaultingId(null);
    }
  };

  const onRunCopartCheck = async (accountId: string) => {
    setRunningId(accountId);

    try {
      const result = await post<CopartRunResult, Record<string, never>>(
        `/auction-accounts/${accountId}/copart-session`,
        {},
      );
      setRunResults((prev) => ({ ...prev, [accountId]: result }));
      showToast({
        title: result.usedCachedSession ? 'Cached session reused' : 'Copart login completed',
        description: result.extractedData,
        variant: 'success',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to run the Copart check.';
      showToast({ title: 'Copart check failed', description: message, variant: 'error' });
    } finally {
      setRunningId(null);
    }
  };

  const isLoading = dealersLoading || accountsLoading;
  const hasBlockingError =
    Boolean(dealersError && !dealersLoading) ||
    Boolean(accountsError && !accountsLoading && accounts.length === 0);

  const getRunTone = (status: string) => runToneMap[status] ?? 'muted';

  const tabs = useMemo<{ key: SettingsTab; label: string; icon: typeof Users }[]>(() => {
    const notificationTab = { key: 'notifications' as const, label: 'Notifications', icon: Bell };
    if (currentUser?.role === 'admin') {
      return [{ key: 'users', label: 'User Management', icon: Users }, notificationTab];
    }
    if (currentUser?.role === 'dealer') {
      return [
        { key: 'auction-accounts', label: 'Auction Accounts', icon: KeyRound },
        notificationTab,
      ];
    }
    return [notificationTab];
  }, [currentUser?.role]);

  useEffect(() => {
    if (!tabs.some((tab) => tab.key === activeTab)) {
      setActiveTab(tabs[0]?.key ?? 'auction-accounts');
    }
  }, [activeTab, tabs]);

  const roleOptions: AppRole[] = ['admin', 'dealer', 'broker', 'customer'];
  const roleBadgeTone: Record<AppRole, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
    admin: 'danger',
    dealer: 'highlight',
    broker: 'success',
    customer: 'muted',
  };
  const pageTitle = currentUser?.role === 'dealer' ? 'Dealership Settings' : 'Settings';
  const pageDescription =
    currentUser?.role === 'dealer'
      ? 'Manage your dealership auction platform integrations and review connected account health.'
      : 'Manage users and roles.';

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        <SegmentedTabs
          tabs={tabs.map((tab) => ({
            id: tab.key,
            label: tab.label,
            icon: <tab.icon size={16} />,
          }))}
          value={activeTab}
          onChange={(tab) => setActiveTab(tab as SettingsTab)}
          ariaLabel="Settings workspace views"
        />

        {activeTab === 'notifications' ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <div>
              <h2 className="text-base font-semibold text-textPrimary">Notification Preferences</h2>
              <p className="mt-1 text-sm text-textSecondary">
                Choose which account events should create in-app and push alerts.
              </p>
            </div>
            {notificationPreferencesError ? (
              <ApiFallback
                title="Unable to load notification preferences"
                message={notificationPreferencesError}
              />
            ) : (
              <div className="divide-y divide-border rounded-md border border-border">
                {[
                  ['bidEvents', 'Bid activity', 'Bid submissions and outbid alerts.'],
                  ['saleChanges', 'Sale changes', 'Won and lost sale outcomes.'],
                  [
                    'approvalRequests',
                    'Approval requests',
                    'Customer bids awaiting broker review.',
                  ],
                  ['paymentDue', 'Payment due', 'Invoices that become overdue.'],
                  [
                    'syncFailures',
                    'Sync failures',
                    'Auction account syncs that fail after retries.',
                  ],
                ].map(([key, label, description]) => {
                  const preferenceKey = key as keyof NotificationPreferences;
                  const enabled = notificationPreferences?.[preferenceKey] ?? true;
                  return (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between gap-4 p-4"
                    >
                      <span>
                        <span className="block text-sm font-medium text-textPrimary">{label}</span>
                        <span className="mt-1 block text-sm text-textSecondary">{description}</span>
                      </span>
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-gold"
                        checked={enabled}
                        disabled={savingPreferences || !notificationPreferences}
                        onChange={async () => {
                          if (!notificationPreferences) return;
                          setSavingPreferences(true);
                          try {
                            await patchRequest<
                              NotificationPreferences,
                              Partial<NotificationPreferences>
                            >('/notifications/preferences', { [preferenceKey]: !enabled });
                            window.location.reload();
                          } catch (error) {
                            showToast({
                              title: 'Preference update failed',
                              description:
                                error instanceof Error
                                  ? error.message
                                  : 'Unable to update notification preferences.',
                              variant: 'error',
                            });
                          } finally {
                            setSavingPreferences(false);
                          }
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            )}
          </Card>
        ) : null}

        {/* Users Tab */}
        {activeTab === 'users' ? (
          <>
            {currentUser?.role === 'admin' ? (
              <Card className="space-y-4 p-4 sm:p-6">
                <div className="flex items-center gap-2">
                  <UserPlus size={18} className="text-gold" />
                  <h2 className="text-base font-semibold">Create User</h2>
                </div>
                <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" onSubmit={onCreateUser}>
                  <Input
                    placeholder="Full name"
                    value={createUserForm.name}
                    onChange={(e) => setCreateUserForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                  <Input
                    placeholder="Email"
                    type="email"
                    value={createUserForm.email}
                    onChange={(e) => setCreateUserForm((p) => ({ ...p, email: e.target.value }))}
                    required
                  />
                  <Input
                    placeholder="Password"
                    type="password"
                    value={createUserForm.password}
                    onChange={(e) => setCreateUserForm((p) => ({ ...p, password: e.target.value }))}
                    required
                    minLength={8}
                  />
                  <FilterSelect
                    label="Role"
                    value={createUserForm.role}
                    onChange={(e) =>
                      setCreateUserForm((p) => ({ ...p, role: e.target.value as AppRole }))
                    }
                  >
                    {roleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </FilterSelect>
                  <div className="md:col-span-2 xl:col-span-4">
                    <Button type="submit" disabled={creatingUser}>
                      {creatingUser ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <UserPlus className="mr-2 h-4 w-4" />
                      )}
                      {creatingUser ? 'Creating...' : 'Create User'}
                    </Button>
                  </div>
                </form>
              </Card>
            ) : null}

            <Card className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center gap-2">
                <Shield size={18} className="text-gold" />
                <h2 className="text-base font-semibold">All Users</h2>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Input
                  placeholder="Search by name or email"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUsersPage(1);
                  }}
                />
                <FilterSelect
                  label="Filter by role"
                  value={userRoleFilter}
                  onChange={(e) => {
                    setUserRoleFilter(e.target.value as 'all' | AppRole);
                    setUsersPage(1);
                  }}
                >
                  <option value="all">All roles</option>
                  {roleOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </FilterSelect>
              </div>

              {usersLoading ? <PageSkeleton cards={1} rows={5} /> : null}
              {usersError && !usersLoading ? (
                <ApiFallback title="Unable to load users" message={usersError} />
              ) : null}

              {!usersLoading && !usersError ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-sm">
                    <thead>
                      <tr>
                        {['Name', 'Email', 'Role', 'Verification', 'Created', 'Actions'].map(
                          (h) => (
                            <th
                              key={h}
                              className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                            >
                              {h}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {users.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-6 text-center text-textSecondary">
                            No users match the filters.
                          </td>
                        </tr>
                      ) : (
                        users.map((user) => (
                          <tr key={user.id} className="transition-colors hover:bg-background/70">
                            <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                              {user.name}
                            </td>
                            <td className="border-b border-border px-3 py-3 text-textSecondary">
                              {user.email}
                            </td>
                            <td className="border-b border-border px-3 py-3">
                              <StatusBadge label={user.role} tone={roleBadgeTone[user.role]} />
                            </td>
                            <td className="border-b border-border px-3 py-3">
                              <div className="flex flex-col gap-1">
                                <StatusBadge
                                  label={user.emailVerifiedAt ? 'Verified' : 'Unverified'}
                                  tone={user.emailVerifiedAt ? 'success' : 'warning'}
                                />
                                <span className="text-xs text-textSecondary">
                                  {user.emailVerifiedAt
                                    ? new Date(user.emailVerifiedAt).toLocaleDateString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric',
                                      })
                                    : 'Email login blocked until verified'}
                                </span>
                              </div>
                            </td>
                            <td className="border-b border-border px-3 py-3 text-textSecondary">
                              {new Date(user.createdAt).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="border-b border-border px-3 py-3">
                              {currentUser?.role === 'admin' && user.id !== currentUser.id ? (
                                <div className="flex flex-wrap gap-2">
                                  {!user.emailVerifiedAt ? (
                                    <Button
                                      variant="outline"
                                      className="h-8 gap-2 px-2"
                                      onClick={() => onVerifyUser(user.id)}
                                      disabled={verifyingUserId === user.id}
                                    >
                                      {verifyingUserId === user.id ? (
                                        <Loader2 size={14} className="animate-spin" />
                                      ) : (
                                        <CheckCircle2 size={14} />
                                      )}
                                      {verifyingUserId === user.id ? 'Verifying...' : 'Verify'}
                                    </Button>
                                  ) : null}
                                  <Button
                                    variant="outline"
                                    className="h-8 gap-2 px-2"
                                    onClick={() => openUserEditor(user)}
                                  >
                                    <Pencil size={14} />
                                    Edit
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    className="h-8 gap-2 px-2 text-red-600 hover:text-red-700"
                                    onClick={() => onDeleteUser(user.id)}
                                    disabled={deletingUserId === user.id}
                                  >
                                    {deletingUserId === user.id ? (
                                      <Loader2 size={14} className="animate-spin" />
                                    ) : (
                                      <Trash2 size={14} />
                                    )}
                                    Delete
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-xs text-textSecondary">
                                  {user.id === currentUser?.id ? 'You' : '—'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {editingUser ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
                  <Card className="w-full max-w-lg p-5 shadow-xl">
                    <div className="mb-5 flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-lg font-semibold text-textPrimary">Edit User</h3>
                        <p className="text-sm text-textSecondary">
                          Update personal details, role, or password for {editingUser.name}.
                        </p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => setEditingUser(null)}>
                        Cancel
                      </Button>
                    </div>
                    <form className="space-y-4" onSubmit={onUpdateUser}>
                      <Input
                        aria-label="Full name"
                        value={userEditForm.name}
                        onChange={(event) =>
                          setUserEditForm((current) => ({ ...current, name: event.target.value }))
                        }
                        required
                      />
                      <Input
                        aria-label="Email"
                        type="email"
                        value={userEditForm.email}
                        onChange={(event) =>
                          setUserEditForm((current) => ({ ...current, email: event.target.value }))
                        }
                        required
                      />
                      <FilterSelect
                        label="Role"
                        value={userEditForm.role}
                        onChange={(event) =>
                          setUserEditForm((current) => ({
                            ...current,
                            role: event.target.value as AppRole,
                          }))
                        }
                      >
                        {roleOptions.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </FilterSelect>
                      <Input
                        aria-label="New password"
                        type="password"
                        placeholder="New password (leave blank to keep current)"
                        value={userEditForm.password}
                        onChange={(event) =>
                          setUserEditForm((current) => ({
                            ...current,
                            password: event.target.value,
                          }))
                        }
                        minLength={userEditForm.password ? 8 : undefined}
                      />
                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEditingUser(null)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={savingUserId === editingUser.id}>
                          {savingUserId === editingUser.id ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : null}
                          Save User
                        </Button>
                      </div>
                    </form>
                  </Card>
                </div>
              ) : null}

              {!usersLoading && !usersError && users.length > 0 ? (
                <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-textSecondary">
                    Showing {usersOffset + 1}-{usersOffset + users.length} of {usersTotal}
                  </p>
                  <div className="flex items-center gap-2">
                    <FilterSelect
                      label="Rows per page"
                      value={String(usersPageSize)}
                      onChange={(e) => {
                        setUsersPageSize(Number(e.target.value));
                        setUsersPage(1);
                      }}
                      className="w-28"
                    >
                      {[5, 8, 10, 20, 50].map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </FilterSelect>
                    <Button
                      variant="outline"
                      className="h-9 px-3"
                      onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                      disabled={usersPage === 1}
                    >
                      <ChevronLeft size={16} />
                    </Button>
                    <span className="text-sm text-textSecondary">
                      Page {usersPage} of {usersTotalPages}
                    </span>
                    <Button
                      variant="outline"
                      className="h-9 px-3"
                      onClick={() => setUsersPage((p) => Math.min(usersTotalPages, p + 1))}
                      disabled={usersPage === usersTotalPages}
                    >
                      <ChevronRight size={16} />
                    </Button>
                  </div>
                </div>
              ) : null}
            </Card>
          </>
        ) : null}

        {/* Auction Accounts Tab */}
        {activeTab === 'auction-accounts' ? (
          <>
            <Card className="space-y-4 p-4 sm:p-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h2 className="text-base font-semibold">Auction accounts</h2>
                  <p className="mt-1 text-sm text-textSecondary">
                    {selectedDealer
                      ? currentUser?.role === 'dealer'
                        ? `Managing ${selectedDealer.name} auction integrations.`
                        : `Managing ${selectedDealer.name}.`
                      : 'Select a dealer to manage stored auction credentials.'}
                  </p>
                </div>
                <div className="w-full md:w-[320px]">
                  <FilterSelect
                    label="Dealer"
                    value={selectedDealerId}
                    onChange={(event) => setSelectedDealerId(event.target.value)}
                    disabled={visibleDealers.length <= 1}
                  >
                    {visibleDealers.map((dealer) => (
                      <option key={dealer.id} value={dealer.id}>
                        {dealer.name}
                      </option>
                    ))}
                  </FilterSelect>
                </div>
              </div>
            </Card>

            <Card className="space-y-4 p-4 sm:p-6">
              <h2 className="text-base font-semibold">Add account</h2>
              <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" onSubmit={onCreateAccount}>
                <FilterSelect
                  label="Dealer"
                  value={formState.dealerId}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, dealerId: event.target.value }))
                  }
                  disabled={visibleDealers.length <= 1 || submitting}
                >
                  {visibleDealers.map((dealer) => (
                    <option key={dealer.id} value={dealer.id}>
                      {dealer.name}
                    </option>
                  ))}
                </FilterSelect>
                <FilterSelect
                  label="Platform"
                  value={formState.platform}
                  onChange={(event) =>
                    setFormState((prev) => ({
                      ...prev,
                      platform: event.target.value as AuctionPlatform,
                    }))
                  }
                  disabled={submitting}
                >
                  <option value="copart">COPART</option>
                  <option value="iaai">IAAI</option>
                </FilterSelect>
                <FilterSelect
                  label="Status"
                  value={formState.status}
                  onChange={(event) =>
                    setFormState((prev) => ({
                      ...prev,
                      status: event.target.value as CreateAuctionAccountPayload['status'],
                    }))
                  }
                  disabled={submitting}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </FilterSelect>
                <Input
                  placeholder="Account email"
                  type="email"
                  value={formState.email}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, email: event.target.value }))
                  }
                  required
                  disabled={submitting}
                />
                <Input
                  placeholder="Account password"
                  type="password"
                  value={formState.password}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, password: event.target.value }))
                  }
                  required
                  disabled={submitting}
                />
                {accountSetupProgress ? (
                  <div className="md:col-span-2 xl:col-span-3">
                    <AccountSetupProgress {...accountSetupProgress} />
                  </div>
                ) : null}
                <div className="md:col-span-2 xl:col-span-3">
                  <Button type="submit" disabled={submitting || !formState.dealerId}>
                    {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    {submitting
                      ? formState.platform === 'copart'
                        ? 'Linking Copart Account...'
                        : 'Saving account...'
                      : 'Save auction account'}
                  </Button>
                </div>
              </form>
            </Card>

            <Card className="space-y-4 p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">Stored accounts</h2>
                  <p className="mt-1 text-sm text-textSecondary">
                    {currentUser?.role === 'dealer'
                      ? 'Run the Copart automation against a saved account and reuse the session for 24 hours across your dealership workflows. The default account is used for sync and auction data when a specific account is not selected.'
                      : 'Run the Copart automation against a saved account and reuse the session for 24 hours. The default account is used for sync and auction data when a specific account is not selected.'}
                  </p>
                </div>
              </div>

              {isLoading ? <PageSkeleton cards={1} rows={5} /> : null}
              {hasBlockingError ? (
                <ApiFallback
                  title="Unable to load auction settings"
                  message={dealersError || accountsError || 'Unknown error'}
                />
              ) : null}

              {!isLoading && !hasBlockingError ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-sm">
                    <caption className="sr-only">Auction accounts table</caption>
                    <thead>
                      <tr>
                        {['Platform', 'Email', 'Status', 'Last Check', 'Session', 'Actions'].map(
                          (column) => (
                            <th
                              key={column}
                              className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                            >
                              {column}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {accounts.map((account) => {
                        const runResult = runResults[account.id];
                        const displayStatus =
                          runResult?.lastRunStatus ?? account.lastRunStatus ?? 'not-run';
                        const displayCheckedAt = runResult?.checkedAt ?? account.lastRunAt;
                        const displayExpiry =
                          runResult?.cookieExpiresAt ?? account.lastSessionExpiresAt;
                        const displayDetails = runResult?.details ?? account.lastRunDetails;
                        const syncSummary = displayDetails?.syncSummary;
                        return (
                          <tr key={account.id} className="transition-colors hover:bg-background/70">
                            <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                              <div className="flex items-center gap-2">
                                <span>{account.platform.toUpperCase()}</span>
                                {account.isDefault ? (
                                  <StatusBadge label="Default" tone="highlight" />
                                ) : null}
                              </div>
                            </td>
                            <td className="border-b border-border px-3 py-3 text-textSecondary">
                              {account.email}
                            </td>
                            <td className="border-b border-border px-3 py-3">
                              <StatusBadge
                                label={displayStatus.replace('-', ' ')}
                                tone={getRunTone(displayStatus)}
                              />
                            </td>
                            <td className="border-b border-border px-3 py-3 text-textSecondary">
                              {displayCheckedAt ? new Date(displayCheckedAt).toLocaleString() : '—'}
                            </td>
                            <td className="border-b border-border px-3 py-3 text-textSecondary">
                              <div className="space-y-1 text-xs">
                                <p>
                                  {displayDetails?.loginMode === 'cached'
                                    ? '🔄 Cached'
                                    : displayDetails?.loginMode === 'fresh'
                                      ? '🔑 Fresh login'
                                      : '—'}
                                </p>
                                <p>
                                  {displayExpiry
                                    ? `Expires ${new Date(displayExpiry).toLocaleString()}`
                                    : 'No session'}
                                </p>
                                {syncSummary ? (
                                  <p className="text-textSecondary">
                                    {syncSummary.vehiclesCreated + syncSummary.vehiclesUpdated}{' '}
                                    vehicles · {syncSummary.bidsCreated} bids
                                  </p>
                                ) : null}
                              </div>
                            </td>
                            <td className="border-b border-border px-3 py-3">
                              <div className="flex gap-2">
                                <Button
                                  variant={account.isDefault ? 'outline' : 'ghost'}
                                  onClick={() => onSetDefaultAccount(account.id)}
                                  disabled={
                                    account.isDefault ||
                                    defaultingId === account.id ||
                                    deletingId === account.id ||
                                    runningId === account.id
                                  }
                                >
                                  {defaultingId === account.id ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : null}
                                  {account.isDefault ? 'Default' : 'Set default'}
                                </Button>
                                <Button
                                  variant="outline"
                                  onClick={() => onRunCopartCheck(account.id)}
                                  disabled={
                                    runningId === account.id || account.platform !== 'copart'
                                  }
                                >
                                  {runningId === account.id ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : (
                                    <Play className="mr-2 h-4 w-4" />
                                  )}
                                  {runningId === account.id ? 'Running...' : 'Run Copart check'}
                                </Button>
                                <Button
                                  variant="ghost"
                                  onClick={() => onDeleteAccount(account.id)}
                                  disabled={deletingId === account.id || runningId === account.id}
                                >
                                  {deletingId === account.id ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="mr-2 h-4 w-4" />
                                  )}
                                  Delete
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {!isLoading && !hasBlockingError ? (
                <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-textSecondary">
                    Showing {accountsOffset + (accounts.length ? 1 : 0)}-
                    {accountsOffset + accounts.length} of {accountsTotal}
                  </p>
                  <div className="flex items-center gap-2">
                    <FilterSelect
                      label="Rows per page"
                      value={String(accountsPageSize)}
                      onChange={(event) => {
                        setAccountsPageSize(Number(event.target.value));
                        setAccountsPage(1);
                      }}
                      className="w-28"
                    >
                      {[5, 8, 10, 20, 50].map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </FilterSelect>
                    <Button
                      variant="outline"
                      className="h-9 px-3"
                      onClick={() => setAccountsPage((page) => Math.max(1, page - 1))}
                      disabled={accountsPage === 1}
                    >
                      <ChevronLeft size={16} />
                    </Button>
                    <span className="text-sm text-textSecondary">
                      Page {accountsPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      className="h-9 px-3"
                      onClick={() => setAccountsPage((page) => Math.min(totalPages, page + 1))}
                      disabled={accountsPage === totalPages}
                    >
                      <ChevronRight size={16} />
                    </Button>
                  </div>
                </div>
              ) : null}

              {!isLoading && !hasBlockingError && accounts.length === 0 ? (
                <p className="text-sm text-textSecondary">
                  No auction accounts have been stored for this dealer yet.
                </p>
              ) : null}
            </Card>
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
