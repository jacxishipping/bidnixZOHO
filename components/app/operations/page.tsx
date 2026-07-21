'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  CircleAlert,
  LifeBuoy,
  RefreshCcw,
  RotateCcw,
  Search,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useToast } from '@/components/ui/toast-provider';
import { useDebounce } from '@/hooks/useDebounce';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, patch, post, SESSION_ID_STORAGE_KEY } from '@/lib/api';
import { getDefaultRouteForRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import type {
  AuthResponse,
  AuthSession,
  PaginatedResponse,
  SystemHealthResponse,
} from '@/shared/types';

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

type OperationsUser = {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'dealer' | 'broker' | 'customer';
  emailVerifiedAt: string | null;
  status: 'active' | 'suspended' | 'archived';
  forcePasswordChangeAt: string | null;
  createdAt: string;
  activeSessionCount: number;
  lastSessionAt: string | null;
};

type FailedJob = {
  queue: 'bid' | 'sync';
  jobId: string;
  name: string;
  status: string;
  attemptsMade: number;
  attemptsConfigured: number;
  failedReason: string | null;
  processedOn: number | null;
  finishedOn: number | null;
  data: Record<string, unknown>;
};

type AccountHealth = {
  id: string;
  dealerId: string;
  dealerName: string;
  platform: string;
  status: string;
  accountEmail: string;
  accessGrantCount: number;
  lastRunStatus: string | null;
  checkedAt: string | null;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  accountName: string | null;
  extractedData: string | null;
  healthState: 'healthy' | 'attention' | 'failed' | 'inactive';
};

type SecurityPosture = {
  email: { pending: number; retrying: number; exhausted: number };
  users: { suspended: number; archived: number };
  mfa: { eligible: number; enabled: number };
};

type BrowserlessPressure = {
  configuredPerDealerLimit: number;
  activeLeases: Array<{ dealerId: string; activeSessions: number }>;
  unavailableDealers: Array<{ dealerId: string; retryAfterSeconds: number }>;
};

type OperationsTab = 'overview' | 'support' | 'queue' | 'account-health';

const dependencyTone = (status: string) => {
  if (status === 'ok') return 'success';
  if (status === 'not_configured') return 'muted';
  return 'warning';
};

const accountTone = (state: AccountHealth['healthState']) => {
  if (state === 'healthy') return 'success';
  if (state === 'inactive') return 'muted';
  return 'warning';
};

const quickLinks = [
  { href: '/analytics', label: 'Open analytics' },
  { href: '/diagnostics', label: 'Inspect cluster diagnostics' },
  { href: '/activity', label: 'Review activity timeline' },
  { href: '/settings', label: 'Manage users and auction accounts' },
  { href: '/notifications', label: 'Review system alerts' },
];

export default function OperationsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const setUser = useAuthStore((state) => state.setUser);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [activeTab, setActiveTab] = useState<OperationsTab>('overview');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'dealer' | 'broker' | 'customer'>(
    'all',
  );
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [supportReason, setSupportReason] = useState('Investigating an account issue');
  const [impersonatingUserId, setImpersonatingUserId] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [jobTypeFilter, setJobTypeFilter] = useState<'all' | 'sync' | 'bid'>('all');
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<string | null>(null);
  const debouncedUserSearch = useDebounce(userSearch, 250);

  const {
    data: health,
    loading: healthLoading,
    error: healthError,
  } = useGet<SystemHealthResponse>('/health', [refreshNonce]);
  const {
    data: activity,
    loading: activityLoading,
    error: activityError,
  } = useGet<PaginatedResponse<ActivityEvent>>('/activity?limit=6&offset=0', [refreshNonce]);
  const { data: securityPosture } = useGet<SecurityPosture>('/admin-operations/security-posture', [
    refreshNonce,
  ]);
  const { data: browserlessPressure } = useGet<BrowserlessPressure>(
    '/admin-operations/browserless-pressure',
    [refreshNonce],
  );

  const usersUrl = useMemo(() => {
    const params = new URLSearchParams({ limit: '12', offset: '0' });

    if (debouncedUserSearch.trim()) {
      params.set('search', debouncedUserSearch.trim());
    }

    if (roleFilter !== 'all') {
      params.set('role', roleFilter);
    }

    return `/users?${params.toString()}`;
  }, [debouncedUserSearch, roleFilter]);

  const jobsUrl = useMemo(() => {
    const params = new URLSearchParams({ limit: '8', offset: '0' });

    if (jobTypeFilter !== 'all') {
      params.set('type', jobTypeFilter);
    }

    return `/admin-operations/jobs/failed?${params.toString()}`;
  }, [jobTypeFilter]);

  const accountHealthUrl = useMemo(
    () => '/admin-operations/auction-account-health?limit=8&offset=0&failedOnly=true',
    [],
  );

  const {
    data: usersResponse,
    loading: usersLoading,
    error: usersError,
  } = useGet<PaginatedResponse<OperationsUser>>(usersUrl, [refreshNonce]);
  const {
    data: sessionsResponse,
    loading: sessionsLoading,
    error: sessionsError,
  } = useGet<AuthSession[]>(
    selectedUserId ? `/auth/admin/users/${selectedUserId}/sessions` : null,
    [refreshNonce],
  );
  const {
    data: jobsResponse,
    loading: jobsLoading,
    error: jobsError,
  } = useGet<PaginatedResponse<FailedJob>>(jobsUrl, [refreshNonce]);
  const {
    data: accountHealthResponse,
    loading: accountHealthLoading,
    error: accountHealthError,
  } = useGet<PaginatedResponse<AccountHealth>>(accountHealthUrl, [refreshNonce]);
  const selectedUser = usersResponse?.data.find((user) => user.id === selectedUserId) ?? null;
  const tabs = [
    { id: 'overview', label: 'Overview', icon: <Activity size={16} /> },
    { id: 'support', label: 'User Support', icon: <LifeBuoy size={16} /> },
    { id: 'queue', label: 'Queue Failures', icon: <RotateCcw size={16} /> },
    { id: 'account-health', label: 'Account Health', icon: <ShieldCheck size={16} /> },
  ] as const;

  useEffect(() => {
    if (!usersResponse?.data.length) {
      setSelectedUserId(null);
      return;
    }

    if (!selectedUserId || !usersResponse.data.some((user) => user.id === selectedUserId)) {
      setSelectedUserId(usersResponse.data[0].id);
    }
  }, [selectedUserId, usersResponse]);

  const triggerRefresh = () => setRefreshNonce((current) => current + 1);

  const handleImpersonate = async () => {
    if (!selectedUser) {
      return;
    }

    setImpersonatingUserId(selectedUser.id);

    try {
      const response = await post<AuthResponse, { reason?: string }>(
        `/auth/impersonate/${selectedUser.id}`,
        {
          reason: supportReason.trim() || undefined,
        },
      );
      localStorage.setItem(SESSION_ID_STORAGE_KEY, response.session.id);
      setUser(response.user);
      showToast({
        title: 'Support session started',
        description: `Now acting as ${selectedUser.email}.`,
        variant: 'success',
      });
      router.replace(getDefaultRouteForRole(response.user.role));
    } catch (error) {
      showToast({
        title: 'Unable to impersonate user',
        description:
          error instanceof Error ? error.message : 'Support session could not be started.',
        variant: 'error',
      });
    } finally {
      setImpersonatingUserId(null);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (!selectedUserId) {
      return;
    }

    setRevokingSessionId(sessionId);

    try {
      await deleteRequest<void>(`/auth/admin/users/${selectedUserId}/sessions/${sessionId}`);
      showToast({
        title: 'Session revoked',
        description: 'The selected session was revoked successfully.',
        variant: 'success',
      });
      triggerRefresh();
    } catch (error) {
      showToast({
        title: 'Unable to revoke session',
        description:
          error instanceof Error ? error.message : 'The selected session could not be revoked.',
        variant: 'error',
      });
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleLifecycleAction = async (
    action: 'suspend' | 'reactivate' | 'archive' | 'revoke-sessions' | 'force-password-change',
  ) => {
    if (!selectedUser) return;
    setLifecycleAction(action);
    try {
      await patch<unknown, Record<string, never>>(`/users/${selectedUser.id}/${action}`, {});
      showToast({
        title: 'User security updated',
        description:
          action === 'force-password-change'
            ? 'Sessions were revoked and reset instructions were queued.'
            : `The user action ${action.replace('-', ' ')} completed.`,
        variant: 'success',
      });
      triggerRefresh();
    } catch (error) {
      showToast({
        title: 'Unable to update user security',
        description:
          error instanceof Error ? error.message : 'The requested action could not be completed.',
        variant: 'error',
      });
    } finally {
      setLifecycleAction(null);
    }
  };

  const handleRetrySyncJob = async (jobId: string) => {
    setRetryingJobId(jobId);

    try {
      await post<{ ok: boolean }, Record<string, never>>(
        `/admin-operations/jobs/sync/${jobId}/retry`,
        {},
      );
      showToast({
        title: 'Sync retry queued',
        description: 'The failed sync job has been re-queued.',
        variant: 'success',
      });
      triggerRefresh();
    } catch (error) {
      showToast({
        title: 'Unable to retry sync job',
        description:
          error instanceof Error ? error.message : 'The failed sync job could not be retried.',
        variant: 'error',
      });
    } finally {
      setRetryingJobId(null);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Operations"
          description="Admin support tooling for live users, sessions, queue failures, scraper health, and operational triage."
          actions={
            <Button type="button" variant="outline" className="gap-2" onClick={triggerRefresh}>
              <RefreshCcw className="h-4 w-4" />
              Refresh surfaces
            </Button>
          }
        />

        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={(tab) => setActiveTab(tab as OperationsTab)}
          ariaLabel="Operations workspace views"
        />

        {healthLoading || activityLoading ? <PageSkeleton cards={3} rows={6} /> : null}
        {healthError ? (
          <ApiFallback title="Unable to load service health" message={healthError} />
        ) : null}
        {activityError ? (
          <ApiFallback title="Unable to load recent activity" message={activityError} />
        ) : null}

        {!healthLoading && !healthError && health ? (
          <div
            className={
              activeTab === 'overview'
                ? 'grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)]'
                : 'mx-auto max-w-5xl'
            }
          >
            <div className="space-y-4">
              <Card className={activeTab === 'overview' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Platform Health</h2>
                    <p className="text-sm text-textSecondary">
                      Current backend dependency status and latency snapshot.
                    </p>
                  </div>
                  <Badge tone={health.status === 'ok' ? 'success' : 'warning'}>
                    {health.status === 'ok' ? 'Healthy' : 'Degraded'}
                  </Badge>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {Object.entries(health.dependencies).map(([key, dependency]) => (
                    <div
                      key={key}
                      className="space-y-3 rounded-xl border border-border bg-background/60 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium capitalize text-textPrimary">{key}</p>
                        <Badge tone={dependencyTone(dependency.status)}>
                          {dependency.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                      <p className="text-sm text-textSecondary">
                        {dependency.latencyMs !== undefined
                          ? `${dependency.latencyMs} ms latency`
                          : 'Latency unavailable'}
                      </p>
                      <p className="flex items-center gap-2 text-xs text-textSecondary">
                        {dependency.status === 'ok' ? (
                          <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        {dependency.status === 'ok'
                          ? 'Dependency reachable'
                          : 'Needs operator attention'}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-border bg-background/60 p-4 text-sm text-textSecondary">
                  Last health sample: {new Date(health.timestamp).toLocaleString('en-US')}
                </div>
              </Card>

              <Card className={activeTab === 'overview' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">
                    Security and Delivery Posture
                  </h2>
                  <p className="text-sm text-textSecondary">
                    Lifecycle, privileged MFA adoption, email delivery, and Browserless pressure.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-border bg-background/60 p-4">
                    <p className="text-xs font-medium uppercase text-textSecondary">Email outbox</p>
                    <p className="mt-2 text-lg font-semibold text-textPrimary">
                      {securityPosture?.email.pending ?? 0} pending
                    </p>
                    <p className="text-xs text-textSecondary">
                      {securityPosture?.email.retrying ?? 0} retrying,{' '}
                      {securityPosture?.email.exhausted ?? 0} exhausted
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background/60 p-4">
                    <p className="text-xs font-medium uppercase text-textSecondary">
                      Account lifecycle
                    </p>
                    <p className="mt-2 text-lg font-semibold text-textPrimary">
                      {securityPosture?.users.suspended ?? 0} suspended
                    </p>
                    <p className="text-xs text-textSecondary">
                      {securityPosture?.users.archived ?? 0} archived
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-background/60 p-4">
                    <p className="text-xs font-medium uppercase text-textSecondary">
                      Privileged MFA
                    </p>
                    <p className="mt-2 text-lg font-semibold text-textPrimary">
                      {securityPosture?.mfa.enabled ?? 0}/{securityPosture?.mfa.eligible ?? 0}
                    </p>
                    <p className="text-xs text-textSecondary">Active admins and dealers enrolled</p>
                  </div>
                  <div className="rounded-xl border border-border bg-background/60 p-4">
                    <p className="text-xs font-medium uppercase text-textSecondary">Browserless</p>
                    <p className="mt-2 text-lg font-semibold text-textPrimary">
                      {browserlessPressure?.activeLeases.length ?? 0} active dealer lease
                      {(browserlessPressure?.activeLeases.length ?? 0) === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-textSecondary">
                      Limit {browserlessPressure?.configuredPerDealerLimit ?? 1}/dealer,{' '}
                      {browserlessPressure?.unavailableDealers.length ?? 0} cooling down
                    </p>
                  </div>
                </div>
              </Card>

              <Card className={activeTab === 'overview' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-semibold text-textPrimary">Recent Activity</h2>
                    <p className="text-sm text-textSecondary">
                      Most recent auditable events flowing through the platform.
                    </p>
                  </div>
                  <Link
                    href="/activity"
                    className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-textPrimary transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  >
                    Open timeline
                  </Link>
                </div>

                <div className="space-y-3">
                  {(activity?.data ?? []).length === 0 ? (
                    <p className="text-sm text-textSecondary">No activity captured yet.</p>
                  ) : (
                    activity?.data.map((event) => (
                      <div
                        key={event.id}
                        className="flex gap-3 rounded-xl border border-border bg-background/60 p-4"
                      >
                        <div className="mt-0.5 rounded-full bg-gold/10 p-2 text-gold">
                          <Activity size={16} />
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-textPrimary">{event.title}</p>
                          {event.body ? (
                            <p className="text-sm text-textSecondary">{event.body}</p>
                          ) : null}
                          <p className="text-xs text-textSecondary">
                            {formatDistanceToNow(new Date(event.createdAt), { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className={activeTab === 'support' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Support Console</h2>
                  <p className="text-sm text-textSecondary">
                    Search users, review their active sessions, revoke risky sessions, and open a
                    support impersonation session.
                  </p>
                </div>

                <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                  <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-[220px] flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textSecondary" />
                        <Input
                          value={userSearch}
                          onChange={(event) => setUserSearch(event.target.value)}
                          placeholder="Search by user name or email"
                          className="pl-9"
                        />
                      </div>
                      <select
                        value={roleFilter}
                        onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
                        className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-textPrimary"
                      >
                        <option value="all">All roles</option>
                        <option value="admin">Admins</option>
                        <option value="dealer">Dealers</option>
                        <option value="broker">Brokers</option>
                        <option value="customer">Customers</option>
                      </select>
                    </div>

                    {usersError ? <p className="text-sm text-red-600">{usersError}</p> : null}
                    {usersLoading ? (
                      <p className="text-sm text-textSecondary">Loading users…</p>
                    ) : null}
                    {!usersLoading && usersResponse?.data.length === 0 ? (
                      <p className="text-sm text-textSecondary">
                        No users match the current filters.
                      </p>
                    ) : null}

                    <div className="space-y-2">
                      {usersResponse?.data.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => setSelectedUserId(user.id)}
                          className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${selectedUserId === user.id ? 'border-gold bg-gold/5' : 'border-border bg-card hover:bg-background'}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1">
                              <p className="text-sm font-medium text-textPrimary">{user.name}</p>
                              <p className="text-sm text-textSecondary">{user.email}</p>
                              <p className="text-xs text-textSecondary">
                                Joined{' '}
                                {formatDistanceToNow(new Date(user.createdAt), { addSuffix: true })}
                              </p>
                            </div>
                            <div className="space-y-2 text-right">
                              <Badge tone={user.emailVerifiedAt ? 'success' : 'warning'}>
                                {user.role}
                              </Badge>
                              <p className="text-xs capitalize text-textSecondary">{user.status}</p>
                              <p className="text-xs text-textSecondary">
                                {user.activeSessionCount} active session
                                {user.activeSessionCount === 1 ? '' : 's'}
                              </p>
                              <p className="text-xs text-textSecondary">
                                {user.lastSessionAt
                                  ? `Last used ${formatDistanceToNow(new Date(user.lastSessionAt), { addSuffix: true })}`
                                  : 'No active sessions'}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 rounded-xl border border-border bg-background/60 p-4">
                    {selectedUser ? (
                      <>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-textPrimary">
                                {selectedUser.name}
                              </p>
                              <p className="text-sm text-textSecondary">{selectedUser.email}</p>
                            </div>
                            <Badge tone={selectedUser.emailVerifiedAt ? 'success' : 'warning'}>
                              {selectedUser.emailVerifiedAt ? 'Verified' : 'Needs verification'}
                            </Badge>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <label className="text-xs font-medium uppercase tracking-wide text-textSecondary">
                            Support reason
                          </label>
                          <Input
                            value={supportReason}
                            onChange={(event) => setSupportReason(event.target.value)}
                            placeholder="Why are you opening this support session?"
                          />
                        </div>

                        <Button
                          type="button"
                          className="w-full gap-2"
                          onClick={() => void handleImpersonate()}
                          disabled={
                            impersonatingUserId === selectedUser.id || selectedUser.role === 'admin'
                          }
                        >
                          <LifeBuoy className="h-4 w-4" />
                          {selectedUser.role === 'admin'
                            ? 'Admins cannot be impersonated'
                            : impersonatingUserId === selectedUser.id
                              ? 'Opening support session…'
                              : 'Impersonate for support'}
                        </Button>

                        <div className="space-y-3 border-t border-border pt-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-semibold text-textPrimary">
                              Account Lifecycle
                            </h3>
                            <Badge tone={selectedUser.status === 'active' ? 'success' : 'warning'}>
                              {selectedUser.status}
                            </Badge>
                          </div>
                          {selectedUser.forcePasswordChangeAt ? (
                            <p className="text-xs text-amber-700">
                              Password reset required before the next sign-in.
                            </p>
                          ) : null}
                          <div className="flex flex-wrap gap-2">
                            {selectedUser.status === 'active' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleLifecycleAction('suspend')}
                                disabled={lifecycleAction !== null}
                              >
                                {lifecycleAction === 'suspend' ? 'Suspending...' : 'Suspend'}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleLifecycleAction('reactivate')}
                                disabled={lifecycleAction !== null}
                              >
                                {lifecycleAction === 'reactivate'
                                  ? 'Reactivating...'
                                  : 'Reactivate'}
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void handleLifecycleAction('revoke-sessions')}
                              disabled={lifecycleAction !== null}
                            >
                              {lifecycleAction === 'revoke-sessions'
                                ? 'Revoking...'
                                : 'Revoke all sessions'}
                            </Button>
                            {selectedUser.role !== 'broker' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleLifecycleAction('force-password-change')}
                                disabled={lifecycleAction !== null}
                              >
                                {lifecycleAction === 'force-password-change'
                                  ? 'Queuing reset...'
                                  : 'Require password reset'}
                              </Button>
                            ) : null}
                            {selectedUser.status !== 'archived' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="text-red-600 hover:text-red-700"
                                onClick={() => void handleLifecycleAction('archive')}
                                disabled={lifecycleAction !== null}
                              >
                                {lifecycleAction === 'archive' ? 'Archiving...' : 'Archive'}
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        <div className="space-y-3 border-t border-border pt-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-semibold text-textPrimary">
                              Active sessions
                            </h3>
                            <p className="text-xs text-textSecondary">
                              {sessionsResponse?.length ?? 0} active
                            </p>
                          </div>

                          {sessionsError ? (
                            <p className="text-sm text-red-600">{sessionsError}</p>
                          ) : null}
                          {sessionsLoading ? (
                            <p className="text-sm text-textSecondary">Loading sessions…</p>
                          ) : null}
                          {!sessionsLoading &&
                          !sessionsError &&
                          (sessionsResponse?.length ?? 0) === 0 ? (
                            <p className="text-sm text-textSecondary">
                              No active sessions found for this user.
                            </p>
                          ) : null}

                          <div className="space-y-2">
                            {sessionsResponse?.map((session) => (
                              <div
                                key={session.id}
                                className="rounded-xl border border-border bg-card px-3 py-3"
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="space-y-1 text-xs text-textSecondary">
                                    <p className="text-sm font-medium text-textPrimary">
                                      {session.ipAddress ? `IP ${session.ipAddress}` : 'Unknown IP'}
                                    </p>
                                    <p>Started {new Date(session.createdAt).toLocaleString()}</p>
                                    <p>Last used {new Date(session.lastUsedAt).toLocaleString()}</p>
                                    <p>Expires {new Date(session.expiresAt).toLocaleString()}</p>
                                    {session.impersonatedByUserId ? (
                                      <p>Support session by admin {session.impersonatedByUserId}</p>
                                    ) : null}
                                    {session.supportReason ? (
                                      <p>Reason: {session.supportReason}</p>
                                    ) : null}
                                  </div>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    className="text-red-600 hover:text-red-700"
                                    onClick={() => void handleRevokeSession(session.id)}
                                    disabled={revokingSessionId === session.id}
                                  >
                                    {revokingSessionId === session.id ? 'Revoking…' : 'Revoke'}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-textSecondary">
                        Select a user to inspect sessions and open a support session.
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            </div>

            <div className="space-y-4">
              <Card className={activeTab === 'queue' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Failed Jobs</h2>
                  <p className="text-sm text-textSecondary">
                    Inspect permanently failed queue jobs and retry sync work without dropping into
                    Redis or Bull Board.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={jobTypeFilter === 'all' ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => setJobTypeFilter('all')}
                  >
                    All
                  </Button>
                  <Button
                    type="button"
                    variant={jobTypeFilter === 'sync' ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => setJobTypeFilter('sync')}
                  >
                    Sync
                  </Button>
                  <Button
                    type="button"
                    variant={jobTypeFilter === 'bid' ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => setJobTypeFilter('bid')}
                  >
                    Bid
                  </Button>
                </div>

                {jobsError ? <p className="text-sm text-red-600">{jobsError}</p> : null}
                {jobsLoading ? (
                  <p className="text-sm text-textSecondary">Loading failed jobs…</p>
                ) : null}
                {!jobsLoading && (jobsResponse?.data.length ?? 0) === 0 ? (
                  <p className="text-sm text-textSecondary">
                    No failed jobs in the current queue window.
                  </p>
                ) : null}

                <div className="space-y-3">
                  {jobsResponse?.data.map((job) => (
                    <div
                      key={`${job.queue}:${job.jobId}`}
                      className="rounded-xl border border-border bg-background/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge tone="warning">{job.queue}</Badge>
                            <span className="text-sm font-medium text-textPrimary">{job.name}</span>
                          </div>
                          <p className="text-xs text-textSecondary">Job {job.jobId}</p>
                          <p className="text-sm text-textSecondary">
                            {job.failedReason ?? 'No failure reason recorded.'}
                          </p>
                          <p className="text-xs text-textSecondary">
                            Attempts {job.attemptsMade}/{job.attemptsConfigured}
                            {job.finishedOn
                              ? ` • Failed ${formatDistanceToNow(new Date(job.finishedOn), { addSuffix: true })}`
                              : ''}
                          </p>
                        </div>

                        {job.queue === 'sync' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-2"
                            onClick={() => void handleRetrySyncJob(job.jobId)}
                            disabled={retryingJobId === job.jobId}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {retryingJobId === job.jobId ? 'Retrying…' : 'Retry sync'}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className={activeTab === 'account-health' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Auction Account Health</h2>
                  <p className="text-sm text-textSecondary">
                    Scraper/account health for connected auction credentials that need operator
                    attention.
                  </p>
                </div>

                {accountHealthError ? (
                  <p className="text-sm text-red-600">{accountHealthError}</p>
                ) : null}
                {accountHealthLoading ? (
                  <p className="text-sm text-textSecondary">Loading auction account health…</p>
                ) : null}
                {!accountHealthLoading && (accountHealthResponse?.data.length ?? 0) === 0 ? (
                  <p className="text-sm text-textSecondary">
                    No auction accounts currently need attention.
                  </p>
                ) : null}

                <div className="space-y-3">
                  {accountHealthResponse?.data.map((account) => (
                    <div
                      key={account.id}
                      className="rounded-xl border border-border bg-background/60 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-textPrimary">
                              {account.dealerName}
                            </span>
                            <Badge tone={accountTone(account.healthState)}>
                              {account.healthState}
                            </Badge>
                          </div>
                          <p className="text-sm text-textSecondary">{account.accountEmail}</p>
                          <p className="text-xs text-textSecondary">
                            {account.platform.toUpperCase()} • {account.accessGrantCount} access
                            grant{account.accessGrantCount === 1 ? '' : 's'}
                          </p>
                        </div>

                        <Link
                          href="/auction-accounts"
                          className="inline-flex items-center gap-1 text-sm font-medium text-gold hover:underline"
                        >
                          Open
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </div>

                      <div className="mt-3 space-y-2 text-xs text-textSecondary">
                        <p>
                          Last run:{' '}
                          {account.checkedAt
                            ? new Date(account.checkedAt).toLocaleString()
                            : 'Never'}
                        </p>
                        <p>
                          Cookie expiry:{' '}
                          {account.cookieExpiresAt
                            ? new Date(account.cookieExpiresAt).toLocaleString()
                            : 'Unavailable'}
                        </p>
                        <p>Login mode: {account.loginMode ?? 'Unknown'}</p>
                        <p>
                          Status: {account.status} / {account.lastRunStatus ?? 'pending'}
                        </p>
                        {account.accountName ? (
                          <p>Detected account: {account.accountName}</p>
                        ) : null}
                        {account.extractedData ? (
                          <p className="break-words">{account.extractedData}</p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className={activeTab === 'overview' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Quick Actions</h2>
                  <p className="text-sm text-textSecondary">
                    Jump into the admin surfaces used most often during incidents and support
                    escalations.
                  </p>
                </div>

                <div className="space-y-3">
                  {quickLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm font-medium text-textPrimary transition-colors hover:bg-background"
                    >
                      <span>{link.label}</span>
                      <ArrowRight size={16} className="text-textSecondary" />
                    </Link>
                  ))}
                </div>
              </Card>

              <Card className={activeTab === 'overview' ? 'space-y-4 p-4 sm:p-6' : 'hidden'}>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-textPrimary">Operator Notes</h2>
                  <p className="text-sm text-textSecondary">
                    Fast checks to use when rollout or live bidding behavior looks suspicious.
                  </p>
                </div>

                <div className="space-y-3 text-sm text-textSecondary">
                  <div className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
                    <ShieldCheck size={18} className="mt-0.5 text-emerald-600" />
                    <p>
                      Use the deploy workflow health gates plus this page to confirm Redis and
                      Browserless recovered after each rollout.
                    </p>
                  </div>
                  <div className="flex gap-3 rounded-xl border border-border bg-background/60 p-4">
                    <CircleAlert size={18} className="mt-0.5 text-amber-600" />
                    <p>
                      If auth failures, failed jobs, and stale auction sessions rise together, start
                      with Browserless and the connected Copart account health before editing dealer
                      or broker data.
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
