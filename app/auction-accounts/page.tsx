'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Server,
  Users,
  Plus,
  Copy,
  Check,
  Trash2,
  Edit,
  RefreshCcw,
  Loader2,
  History,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useGet } from '@/hooks/useApi';
import { ApiFallback } from '@/components/shared/api-fallback';
import { delete as deleteRequest, get, patch as patchRequest, post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import { formatDistanceToNow } from 'date-fns';
import { useAuthStore } from '@/store/auth-store';
import type { PaginatedResponse } from '@/shared/types';
import { ManageAccessModal } from '@/components/auction-accounts/manage-access-modal';
import { EditAccountModal } from '@/components/auction-accounts/edit-account-modal';

const getErrorMessage = (error: unknown): string | undefined => {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return undefined;
};

type AuctionAccount = {
  id: string;
  platform: 'copart' | 'iaai';
  email: string;
  isDefault: boolean;
  status: string;
  lastRunStatus: string | null;
  lastExtractedValue: string | null;
  lastRunDetails: {
    accountName?: string | null;
    authenticated?: boolean;
    loginMode?: 'cached' | 'fresh';
    cookieExpiresAt?: string | null;
    pageSnapshots?: Array<{
      key: string;
      rowCount: number;
      rows?: Array<{
        normalized?: {
          auctionState?: string | null;
        };
      }>;
    }>;
  } | null;
  lastSessionExpiresAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  dealer?: {
    id: string;
    name: string;
    owner: { id: string; name: string; email: string };
  };
  accessGrants?: Array<{
    id: string;
    brokerId: string | null;
    customerId: string | null;
    status: string;
    canViewLiveBids: boolean;
    canPlacePreBids: boolean;
    canPlaceLiveBids: boolean;
    canViewInvoices: boolean;
    canViewPayments: boolean;
    hideAuctionCredentials: boolean;
    hideMaxBidFromCustomer: boolean;
    requireLogoutCode: boolean;
    createdAt: string;
    broker: {
      id: string;
      brokerCode: string;
      user: { id: string; name: string; email: string };
    } | null;
    customer: {
      id: string;
      customerCode: string | null;
      user: { id: string; name: string; email: string };
    } | null;
  }>;
};

type BrowserlessDiagnosticsResponse = {
  browserlessUrl: string | null;
  browserlessOrigin: string | null;
  tokenSource: 'BROWSERLESS_TOKEN' | 'TOKEN' | 'default-fallback' | 'missing';
  tokenConfigured: boolean;
  tokenPreview: string | null;
  probe: {
    checkedAt: string;
    status: 'ok' | 'auth_failed' | 'unavailable' | 'error' | 'skipped';
    httpStatus: number | null;
    message: string;
    endpoint: string | null;
  };
};

const DEFAULT_PAGE_SIZE = 10;

const formatRunStatus = (value: string | null) => {
  if (value === 'success') return 'Valid';
  if (value === 'failed') return 'Revoked / Invalid';
  return 'Untested';
};

const stripGreetingPrefix = (value?: string | null) =>
  value?.replace(/^Hi,\s*/i, '').trim() || null;

const getAuctionCounts = (account: AuctionAccount) => {
  const snapshots = account.lastRunDetails?.pageSnapshots ?? [];
  const todaysSnapshot = snapshots.find((snapshot) => snapshot.key === 'todays-auctions');
  const rows = todaysSnapshot?.rows ?? [];
  const liveNowCount = rows.filter((row) => row.normalized?.auctionState === 'live-now').length;
  const laterTodayCount = rows.filter(
    (row) => row.normalized?.auctionState === 'later-today',
  ).length;

  return {
    liveNowCount,
    laterTodayCount,
    totalTodayCount: todaysSnapshot?.rowCount ?? rows.length,
  };
};

const AccountRowSkeleton = () => (
  <Card className="animate-pulse space-y-4 p-4">
    <div className="flex items-start justify-between">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="bg-border h-5 w-24 rounded" />
          <div className="bg-border h-5 w-16 rounded-full" />
        </div>
        <div className="bg-border h-4 w-48 rounded" />
      </div>
      <div className="bg-border h-8 w-24 rounded" />
    </div>
    <div className="flex gap-4">
      <div className="bg-border h-4 w-1/4 rounded" />
      <div className="bg-border h-4 w-1/4 rounded" />
    </div>
  </Card>
);

export default function AuctionAccountsPage() {
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const isAdminView = userRole === 'admin';
  const isDealerView = userRole === 'dealer';
  const isBrokerView = userRole === 'broker';
  const isPrivileged = isAdminView || isDealerView;

  const [currentPage, setCurrentPage] = useState(1);
  const [platformFilter, setPlatformFilter] = useState('');
  const [refetchTrigger, setRefetchTrigger] = useState(0);
  const offset = (currentPage - 1) * DEFAULT_PAGE_SIZE;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [browserlessDiagnostics, setBrowserlessDiagnostics] =
    useState<BrowserlessDiagnosticsResponse | null>(null);
  const [diagnosticsLoading, setDiagnosticsLoading] = useState(false);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [hasAutoCheckedDiagnostics, setHasAutoCheckedDiagnostics] = useState(false);

  const [managingAccount, setManagingAccount] = useState<AuctionAccount | null>(null);
  const [editingAccount, setEditingAccount] = useState<AuctionAccount | null>(null);

  const queryParams = new URLSearchParams({
    limit: String(DEFAULT_PAGE_SIZE),
    offset: String(offset),
  });
  if (platformFilter) queryParams.set('platform', platformFilter);

  // refetchTrigger changes the URL key to force useGet to re-fetch, but is placed
  // after a hash so it never reaches the server (avoids DTO validation errors).
  const {
    data: response,
    loading,
    error,
  } = useGet<PaginatedResponse<AuctionAccount>>(
    `/auction-accounts?${queryParams.toString()}#t=${refetchTrigger}`,
  );

  const accounts = response?.data ?? [];
  const totalPages = response ? getTotalPages(response.total, DEFAULT_PAGE_SIZE) : 0;
  const pageDescription = isBrokerView
    ? 'Review the Copart and IAAI accounts your dealer has connected for proxy bidding. Stored credentials stay hidden from broker users.'
    : isAdminView
      ? 'Review and manage auction accounts across dealerships, including access grants and session refreshes.'
      : 'Connect master Copart and IAAI credentials and manage who can reuse them for proxy bidding.';

  const onCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const onDeleteAccount = async (id: string, email: string) => {
    if (!confirm(`Are you sure you want to permanently delete the account ${email}?`)) return;
    try {
      await deleteRequest(`/auction-accounts/${id}`);
      setRefetchTrigger((t) => t + 1);
    } catch (err: unknown) {
      alert(`Failed to delete account: ${getErrorMessage(err) || 'Unknown error'}`);
    }
  };

  const onTestAccount = async (id: string, email: string) => {
    try {
      await post(`/auction-accounts/${id}/copart-session`, {});
      alert(
        `Copart refresh completed for ${email}. The account name, session cookies, and today's auction lanes were refreshed.`,
      );
      setRefetchTrigger((t) => t + 1);
    } catch (err: unknown) {
      alert(`Failed to refresh account: ${getErrorMessage(err) || 'Unknown error'}`);
    }
  };

  const onSetDefaultAccount = async (id: string) => {
    setDefaultingId(id);

    try {
      await patchRequest(`/auction-accounts/${id}`, { isDefault: true });
      setRefetchTrigger((t) => t + 1);
    } catch (err: unknown) {
      alert(`Failed to set the default account: ${getErrorMessage(err) || 'Unknown error'}`);
    } finally {
      setDefaultingId(null);
    }
  };

  const onCheckBrowserless = useCallback(async () => {
    setDiagnosticsLoading(true);
    setDiagnosticsError(null);

    try {
      const diagnostics = await get<BrowserlessDiagnosticsResponse>(
        '/auction-accounts/copart-live/browserless-diagnostics',
      );
      setBrowserlessDiagnostics(diagnostics);
    } catch (err: unknown) {
      setDiagnosticsError(
        getErrorMessage(err) || 'Unable to check Browserless diagnostics right now.',
      );
    } finally {
      setDiagnosticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isPrivileged || hasAutoCheckedDiagnostics) {
      return;
    }

    setHasAutoCheckedDiagnostics(true);
    void onCheckBrowserless();
  }, [hasAutoCheckedDiagnostics, isPrivileged, onCheckBrowserless]);

  const diagnosticsTone =
    browserlessDiagnostics?.probe.status === 'ok'
      ? 'success'
      : browserlessDiagnostics?.probe.status === 'auth_failed'
        ? 'critical'
        : browserlessDiagnostics?.probe.status === 'skipped'
          ? 'muted'
          : 'warning';

  const diagnosticsStatusLabel = browserlessDiagnostics
    ? browserlessDiagnostics.probe.status === 'ok'
      ? 'Browserless Auth OK'
      : browserlessDiagnostics.probe.status === 'auth_failed'
        ? 'Browserless Auth Failed'
        : browserlessDiagnostics.probe.status === 'skipped'
          ? 'Browserless Not Configured'
          : browserlessDiagnostics.probe.status === 'unavailable'
            ? 'Browserless Unavailable'
            : 'Browserless Probe Error'
    : 'Diagnostics Not Run';

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Auction Accounts"
          description={pageDescription}
          actions={
            <div className="flex items-center gap-3">
              <select
                value={platformFilter}
                onChange={(e) => {
                  setPlatformFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="border-border bg-card focus:border-gold focus:ring-gold h-10 rounded-md border px-3 py-2 text-sm outline-none focus:ring-1"
              >
                <option value="">All Platforms</option>
                <option value="copart">Copart Only</option>
                <option value="iaai">IAAI Only</option>
              </select>

              {isPrivileged && (
                <Button onClick={() => router.push('/auction-accounts/add')}>
                  <Plus className="mr-2" size={16} />
                  Add Account
                </Button>
              )}
            </div>
          }
        />

        <Card className="border-border space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-textPrimary text-sm font-semibold">Browserless Diagnostics</h3>
              <p className="text-textSecondary text-xs">
                Verify Browserless auth and token source used by this runtime.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={onCheckBrowserless}
              disabled={diagnosticsLoading}
            >
              {diagnosticsLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Checking...
                </>
              ) : (
                'Check Browserless'
              )}
            </Button>
          </div>

          {diagnosticsError ? (
            <p className="text-danger text-sm">{diagnosticsError}</p>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={browserlessDiagnostics ? diagnosticsTone : 'muted'}>
                  {diagnosticsStatusLabel}
                </Badge>
                {browserlessDiagnostics?.probe.httpStatus ? (
                  <Badge tone="neutral">HTTP {browserlessDiagnostics.probe.httpStatus}</Badge>
                ) : null}
                {browserlessDiagnostics?.probe.checkedAt ? (
                  <span className="text-textSecondary text-xs">
                    Checked{' '}
                    {formatDistanceToNow(new Date(browserlessDiagnostics.probe.checkedAt), {
                      addSuffix: true,
                    })}
                  </span>
                ) : null}
              </div>

              <p className="text-textPrimary">
                {browserlessDiagnostics?.probe.message ??
                  'Run the diagnostics check to validate Browserless auth.'}
              </p>

              <div className="text-textSecondary grid gap-2 text-xs sm:grid-cols-2">
                <p>
                  Origin:{' '}
                  <span className="text-textPrimary font-mono">
                    {browserlessDiagnostics?.browserlessOrigin ?? 'Not available'}
                  </span>
                </p>
                <p>
                  Token source:{' '}
                  <span className="text-textPrimary font-mono">
                    {browserlessDiagnostics?.tokenSource ?? 'unknown'}
                  </span>
                </p>
                <p>
                  Token configured:{' '}
                  <span className="text-textPrimary font-mono">
                    {browserlessDiagnostics
                      ? browserlessDiagnostics.tokenConfigured
                        ? 'yes'
                        : 'no'
                      : 'unknown'}
                  </span>
                </p>
                <p>
                  Token preview:{' '}
                  <span className="text-textPrimary font-mono">
                    {browserlessDiagnostics?.tokenPreview ?? 'Not available'}
                  </span>
                </p>
              </div>
            </div>
          )}
        </Card>

        {error && <ApiFallback title="Unable to load auction accounts" message={error} />}

        {loading && !accounts.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            <AccountRowSkeleton />
            <AccountRowSkeleton />
            <AccountRowSkeleton />
            <AccountRowSkeleton />
          </div>
        ) : (
          <div className="space-y-4">
            {accounts.length === 0 && !loading && (
              <Card className="text-textSecondary p-8 text-center">
                {isBrokerView
                  ? 'No connected auction accounts are currently available through your dealer access grants.'
                  : isAdminView
                    ? 'No auction accounts are connected yet. Add one and assign it to a dealership to start syncing.'
                    : 'No auction accounts connected. Connect an account to start bidding.'}
              </Card>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {accounts.map((account) => (
                <Card
                  key={account.id}
                  className="group hover:border-gold/30 flex flex-col justify-between p-5 transition-all"
                >
                  <div className="space-y-4">
                    {(() => {
                      const accountName =
                        account.lastRunDetails?.accountName ??
                        stripGreetingPrefix(account.lastExtractedValue);
                      const cookieExpiry =
                        account.lastRunDetails?.cookieExpiresAt ?? account.lastSessionExpiresAt;
                      const lastCheckedAt = account.lastRunAt;
                      const auctionCounts = getAuctionCounts(account);

                      return (
                        <>
                          <div className="mb-2 flex items-start justify-between">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <h3 className="text-lg font-semibold capitalize">
                                  {account.platform}
                                </h3>
                                <Badge
                                  tone={account.status === 'active' ? 'default' : 'muted'}
                                  className="text-xs"
                                >
                                  {account.status}
                                </Badge>
                                {account.isDefault && (
                                  <Badge className="border-gold/40 bg-gold/10 text-gold text-xs">
                                    Default
                                  </Badge>
                                )}
                              </div>
                              <p className="text-textPrimary text-sm font-medium">
                                {accountName || 'Account name pending from Copart dashboard'}
                              </p>
                              <div className="border-border bg-background text-textSecondary flex w-fit items-center gap-2 rounded border px-2 py-1 font-mono text-sm">
                                {account.email}
                                <button
                                  onClick={() => onCopyText(account.email, account.id)}
                                  className="text-textSecondary hover:text-textPrimary transition-colors"
                                  title="Copy email"
                                >
                                  {copiedId === account.id ? (
                                    <Check size={14} className="text-success" />
                                  ) : (
                                    <Copy size={14} />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-2">
                              <Badge className="border-border bg-background text-textSecondary flex gap-1">
                                <Server size={14} />
                                Browserless linked
                              </Badge>
                              {isPrivileged && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="hover:text-success hover:bg-success/10 text-textSecondary h-8 w-8 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                                    title="Refresh Copart Snapshot"
                                    onClick={() => onTestAccount(account.id, account.email)}
                                  >
                                    <RefreshCcw size={16} />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-textSecondary hover:bg-background hover:text-textPrimary h-8 w-8 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                                    title="View Account Activity"
                                    onClick={() =>
                                      router.push(
                                        `/activity?auctionAccountId=${encodeURIComponent(account.id)}`,
                                      )
                                    }
                                  >
                                    <History size={16} />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-textSecondary hover:bg-gold/10 hover:text-gold h-8 w-8 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                                    title="Edit Account"
                                    onClick={() => setEditingAccount(account)}
                                  >
                                    <Edit size={16} />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="hover:text-danger hover:bg-danger/10 text-textSecondary h-8 w-8 p-0 opacity-0 transition-opacity group-hover:opacity-100"
                                    title="Delete Account"
                                    onClick={() => onDeleteAccount(account.id, account.email)}
                                  >
                                    <Trash2 size={16} />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
                            <div className="space-y-1">
                              <span className="text-textSecondary block text-xs">Login Health</span>
                              <span className="flex items-center gap-1.5 text-sm font-medium">
                                <span
                                  className={`h-2 w-2 rounded-full ${account.lastRunStatus === 'success' ? 'bg-success' : account.lastRunStatus === 'failed' ? 'bg-danger' : 'bg-warning'}`}
                                ></span>
                                {formatRunStatus(account.lastRunStatus)}
                                <span className="text-textSecondary ml-1 text-xs">
                                  (
                                  {account.lastRunAt
                                    ? formatDistanceToNow(new Date(account.lastRunAt), {
                                        addSuffix: true,
                                      })
                                    : 'Never Check'}
                                  )
                                </span>
                              </span>
                            </div>
                            <div className="space-y-1">
                              <span className="text-textSecondary block text-xs">Logged In</span>
                              <span className="text-textPrimary font-medium">
                                {lastCheckedAt
                                  ? new Date(lastCheckedAt).toLocaleString()
                                  : 'Not yet verified'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <span className="text-textSecondary block text-xs">
                                Cookie Expiry
                              </span>
                              <span className="text-textPrimary font-medium">
                                {cookieExpiry
                                  ? new Date(cookieExpiry).toLocaleString()
                                  : 'No cookie saved'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <span className="text-textSecondary block text-xs">
                                Today&apos;s Auctions
                              </span>
                              <span className="text-textPrimary font-medium">
                                {auctionCounts.liveNowCount} live now ·{' '}
                                {auctionCounts.laterTodayCount} later
                              </span>
                            </div>
                          </div>

                          <div className="border-border bg-background/70 text-textSecondary rounded-xl border p-3 text-sm">
                            <div className="text-textSecondary flex flex-wrap items-center gap-2 text-xs tracking-wide uppercase">
                              <span>Session source</span>
                              <Badge
                                tone={
                                  account.lastRunDetails?.loginMode === 'cached'
                                    ? 'warning'
                                    : 'default'
                                }
                                className="text-[10px]"
                              >
                                {account.lastRunDetails?.loginMode === 'cached'
                                  ? 'Cached cookies'
                                  : account.lastRunDetails?.loginMode === 'fresh'
                                    ? 'Fresh login'
                                    : 'Pending'}
                              </Badge>
                            </div>
                            <p className="text-textPrimary mt-2">
                              {account.lastExtractedValue ||
                                "Link the Copart account to scrape the dashboard name and today's auction lanes."}
                            </p>
                            <p className="mt-2 text-xs">
                              Stored lot snapshot count: {auctionCounts.totalTodayCount}
                            </p>
                          </div>
                          {account.dealer ? (
                            <div className="border-border bg-background/50 grid gap-2 rounded border p-3 text-sm sm:grid-cols-2">
                              <div>
                                <p className="text-textSecondary text-xs">Owner dealership</p>
                                <p className="text-textPrimary font-medium">
                                  {account.dealer.name}
                                </p>
                              </div>
                              <div>
                                <p className="text-textSecondary text-xs">Dealer owner</p>
                                <p className="text-textPrimary font-medium">
                                  {account.dealer.owner.name}
                                </p>
                              </div>
                            </div>
                          ) : null}
                        </>
                      );
                    })()}
                  </div>

                  <div className="border-border mt-4 flex items-center justify-between border-t pt-4 text-sm">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      {account.accessGrants?.slice(0, 3).map((grant) => {
                        const assignee = grant.broker ?? grant.customer;
                        const assigneeName = assignee?.user.name ?? 'Unassigned user';
                        const assigneeType = grant.broker ? 'Broker' : 'Customer';

                        return (
                          <div
                            key={grant.id}
                            className="border-border bg-background text-textPrimary flex max-w-full items-center gap-1 rounded border px-2 py-1 text-xs"
                            title={`${assigneeType}: ${assigneeName} (${assignee?.user.email ?? 'email unavailable'})`}
                          >
                            <Users size={13} className="text-gold shrink-0" />
                            <span className="truncate">{assigneeName}</span>
                            <span className="text-textSecondary">{assigneeType}</span>
                          </div>
                        );
                      })}
                      {(account.accessGrants?.length ?? 0) > 3 && (
                        <div className="border-border bg-background text-textSecondary ml-1 flex h-7 w-7 items-center justify-center rounded-full border text-[10px] font-medium">
                          +{account.accessGrants!.length - 3}
                        </div>
                      )}
                      {(account.accessGrants?.length ?? 0) === 0 && (
                        <span className="text-textSecondary text-xs">No assignments</span>
                      )}
                    </div>
                    {isPrivileged ? (
                      <div className="flex items-center gap-3">
                        <Button
                          variant={account.isDefault ? 'outline' : 'link'}
                          size="sm"
                          className={
                            account.isDefault
                              ? 'h-8 px-3'
                              : 'text-gold hover:text-gold/80 h-auto p-0 px-2 transition-opacity'
                          }
                          onClick={() => onSetDefaultAccount(account.id)}
                          disabled={account.isDefault || defaultingId === account.id}
                        >
                          {defaultingId === account.id
                            ? 'Saving...'
                            : account.isDefault
                              ? 'Default for sync'
                              : 'Set as default'}
                        </Button>
                        <Button
                          variant="link"
                          size="sm"
                          className="text-gold hover:text-gold/80 h-auto p-0 px-2 transition-opacity"
                          onClick={() => setManagingAccount(account)}
                        >
                          Manage Access &rarr;
                        </Button>
                      </div>
                    ) : (
                      <span className="text-success bg-success/10 border-success/30 rounded border px-2 py-0.5 text-xs font-medium">
                        Access Granted
                      </span>
                    )}
                  </div>
                </Card>
              ))}
            </div>

            {managingAccount && (
              <ManageAccessModal
                open={true}
                onClose={() => setManagingAccount(null)}
                accountId={managingAccount.id}
                accountEmail={managingAccount.email}
                platform={managingAccount.platform}
                grants={managingAccount.accessGrants || []}
                onGrantAdded={() => {
                  setRefetchTrigger((t) => t + 1);
                  setManagingAccount(null); // close or keep open? maybe keep open, wait, if we keep open, we'd need to refetch the single account. better close to refresh or we can close it. let's just close it.
                }}
                onGrantRemoved={() => {
                  setRefetchTrigger((t) => t + 1);
                  setManagingAccount(null);
                }}
              />
            )}

            <EditAccountModal
              open={!!editingAccount}
              account={editingAccount}
              onClose={() => setEditingAccount(null)}
              onSuccess={() => setRefetchTrigger((t) => t + 1)}
            />

            {totalPages > 1 && (
              <div className="bg-background flex items-center justify-between pt-4">
                <p className="text-textSecondary text-sm">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
