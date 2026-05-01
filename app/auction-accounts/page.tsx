'use client';

import { useState } from 'react';
import { Server, Users, Key, Plus, AlertCircle, Copy, Check, Trash2, MoreVertical, Edit, RefreshCcw } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useGet } from '@/hooks/useApi';
import { ApiFallback } from '@/components/shared/api-fallback';
import { delete as deleteRequest, patch as patchRequest, post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import { formatDistanceToNow } from 'date-fns';
import { useAuthStore } from '@/store/auth-store';
import type { PaginatedResponse } from '@/shared/types';
import { ManageAccessModal } from '@/components/auction-accounts/manage-access-modal';
import { CreateAccountModal } from '@/components/auction-accounts/create-account-modal';
import { EditAccountModal } from '@/components/auction-accounts/edit-account-modal';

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
  accessGrants?: any[];
};

const DEFAULT_PAGE_SIZE = 10;

const formatRunStatus = (value: string | null) => {
  if (value === 'success') return 'Valid';
  if (value === 'failed') return 'Revoked / Invalid';
  return 'Untested';
};

const stripGreetingPrefix = (value?: string | null) => value?.replace(/^Hi,\s*/i, '').trim() || null;

const getAuctionCounts = (account: AuctionAccount) => {
  const snapshots = account.lastRunDetails?.pageSnapshots ?? [];
  const todaysSnapshot = snapshots.find((snapshot) => snapshot.key === 'todays-auctions');
  const rows = todaysSnapshot?.rows ?? [];
  const liveNowCount = rows.filter((row) => row.normalized?.auctionState === 'live-now').length;
  const laterTodayCount = rows.filter((row) => row.normalized?.auctionState === 'later-today').length;

  return {
    liveNowCount,
    laterTodayCount,
    totalTodayCount: todaysSnapshot?.rowCount ?? rows.length,
  };
};

const AccountRowSkeleton = () => (
  <Card className="p-4 space-y-4 animate-pulse">
    <div className="flex justify-between items-start">
      <div className="space-y-2">
        <div className="flex gap-2 items-center">
          <div className="h-5 w-24 bg-border rounded" />
          <div className="h-5 w-16 bg-border rounded-full" />
        </div>
        <div className="h-4 w-48 bg-border rounded" />
      </div>
      <div className="h-8 w-24 bg-border rounded" />
    </div>
    <div className="flex gap-4">
      <div className="h-4 w-1/4 bg-border rounded" />
      <div className="h-4 w-1/4 bg-border rounded" />
    </div>
  </Card>
);

export default function AuctionAccountsPage() {
  const userRole = useAuthStore(state => state.user?.role);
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

  const [managingAccount, setManagingAccount] = useState<AuctionAccount | null>(null);
  const [editingAccount, setEditingAccount] = useState<AuctionAccount | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const queryParams = new URLSearchParams({
    limit: String(DEFAULT_PAGE_SIZE),
    offset: String(offset),
  });
  if (platformFilter) queryParams.set('platform', platformFilter);

  // refetchTrigger changes the URL key to force useGet to re-fetch, but is placed
  // after a hash so it never reaches the server (avoids DTO validation errors).
  const { data: response, loading, error } = useGet<PaginatedResponse<AuctionAccount>>(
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
      setRefetchTrigger(t => t + 1);
    } catch (err: any) {
      alert(`Failed to delete account: ${err.message || 'Unknown error'}`);
    }
  };

  const onTestAccount = async (id: string, email: string) => {
    try {
      await post(`/auction-accounts/${id}/copart-session`, {});
      alert(`Copart refresh completed for ${email}. The account name, session cookies, and today's auction lanes were refreshed.`);
      setRefetchTrigger(t => t + 1);
    } catch (err: any) {
      alert(`Failed to refresh account: ${err.message || 'Unknown error'}`);
    }
  };

  const onSetDefaultAccount = async (id: string) => {
    setDefaultingId(id);

    try {
      await patchRequest(`/auction-accounts/${id}`, { isDefault: true });
      setRefetchTrigger((t) => t + 1);
    } catch (err: any) {
      alert(`Failed to set the default account: ${err.message || 'Unknown error'}`);
    } finally {
      setDefaultingId(null);
    }
  };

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
                className="h-10 rounded-md border border-border bg-card px-3 py-2 text-sm outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              >
                <option value="">All Platforms</option>
                <option value="copart">Copart Only</option>
                <option value="iaai">IAAI Only</option>
              </select>

              {isPrivileged && (
                <Button onClick={() => setIsCreateModalOpen(true)}>
                  <Plus className="mr-2" size={16} />
                  Add Account
                </Button>
              )}
            </div>
          }
        />

        {error && (
          <ApiFallback title="Unable to load auction accounts" message={error} />
        )}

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
              <Card className="p-8 text-center text-textSecondary">
                {isBrokerView
                  ? 'No connected auction accounts are currently available through your dealer access grants.'
                  : isAdminView
                  ? 'No auction accounts are connected yet. Add one and assign it to a dealership to start syncing.'
                  : 'No auction accounts connected. Connect an account to start bidding.'}
              </Card>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {accounts.map(account => (
                <Card key={account.id} className="p-5 flex flex-col justify-between hover:border-gold/30 transition-all group">
                  <div className="space-y-4">
                    {(() => {
                      const accountName = account.lastRunDetails?.accountName ?? stripGreetingPrefix(account.lastExtractedValue);
                      const cookieExpiry = account.lastRunDetails?.cookieExpiresAt ?? account.lastSessionExpiresAt;
                      const lastCheckedAt = account.lastRunAt;
                      const auctionCounts = getAuctionCounts(account);

                      return (
                        <>
                    <div className="flex justify-between items-start mb-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-lg capitalize">{account.platform}</h3>
                          <Badge tone={account.status === 'active' ? 'default' : 'muted'} className="text-xs">
                            {account.status}
                          </Badge>
                          {account.isDefault && (
                            <Badge className="border-gold/40 bg-gold/10 text-xs text-gold">
                              Default
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm font-medium text-textPrimary">{accountName || 'Account name pending from Copart dashboard'}</p>
                        <div className="flex items-center gap-2 text-sm text-textSecondary font-mono bg-background px-2 py-1 rounded w-fit border border-border">
                          {account.email}
                          <button
                            onClick={() => onCopyText(account.email, account.id)}
                            className="text-textSecondary hover:text-textPrimary transition-colors"
                            title="Copy email"
                          >
                            {copiedId === account.id ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <Badge className="bg-background text-textSecondary flex gap-1 border-border">
                          <Server size={14} />
                          Browserless linked
                        </Badge>
                        {isPrivileged && (
                            <>
                              <Button 
                                variant="ghost" 
                                size="sm"                                   className="h-8 w-8 p-0 text-textSecondary hover:text-success hover:bg-success/10 opacity-0 group-hover:opacity-100 transition-opacity"
                                  title="Refresh Copart Snapshot"
                                  onClick={() => onTestAccount(account.id, account.email)}
                                >
                                  <RefreshCcw size={16} />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="sm"                                 className="h-8 w-8 p-0 text-textSecondary hover:text-gold hover:bg-gold/10 opacity-0 group-hover:opacity-100 transition-opacity"
                                title="Edit Account"
                                onClick={() => setEditingAccount(account)}
                              >
                                <Edit size={16} />
                              </Button>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-8 w-8 p-0 text-textSecondary hover:text-danger hover:bg-danger/10 opacity-0 group-hover:opacity-100 transition-opacity"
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
                          <span className="flex items-center gap-1.5 font-medium text-sm">
                            <span className={`w-2 h-2 rounded-full ${account.lastRunStatus === 'success' ? 'bg-success' : account.lastRunStatus === 'failed' ? 'bg-danger' : 'bg-warning'}`}></span>
                            {formatRunStatus(account.lastRunStatus)}
                            <span className="text-textSecondary text-xs ml-1">
                              ({account.lastRunAt ? formatDistanceToNow(new Date(account.lastRunAt), { addSuffix: true }) : 'Never Check'})
                            </span>
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-textSecondary block text-xs">Logged In</span>
                        <span className="text-textPrimary font-medium">
                          {lastCheckedAt ? new Date(lastCheckedAt).toLocaleString() : 'Not yet verified'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-textSecondary block text-xs">Cookie Expiry</span>
                        <span className="text-textPrimary font-medium">
                          {cookieExpiry ? new Date(cookieExpiry).toLocaleString() : 'No cookie saved'}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <span className="text-textSecondary block text-xs">Today&apos;s Auctions</span>
                        <span className="text-textPrimary font-medium">
                          {auctionCounts.liveNowCount} live now · {auctionCounts.laterTodayCount} later
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-border bg-background/70 p-3 text-sm text-textSecondary">
                      <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wide text-textSecondary">
                        <span>Session source</span>
                        <Badge tone={account.lastRunDetails?.loginMode === 'cached' ? 'warning' : 'default'} className="text-[10px]">
                          {account.lastRunDetails?.loginMode === 'cached' ? 'Cached cookies' : account.lastRunDetails?.loginMode === 'fresh' ? 'Fresh login' : 'Pending'}
                        </Badge>
                      </div>
                      <p className="mt-2 text-textPrimary">
                        {account.lastExtractedValue || 'Link the Copart account to scrape the dashboard name and today\'s auction lanes.'}
                      </p>
                      <p className="mt-2 text-xs">
                        Stored lot snapshot count: {auctionCounts.totalTodayCount}
                      </p>
                    </div>
                        </>
                      );
                    })()}
                  </div>

                  <div className="mt-4 pt-4 border-t border-border flex justify-between items-center text-sm">
                    <div className="flex -space-x-1.5 items-center">
                      {account.accessGrants?.slice(0, 3).map((grant, i) => (
                        <div key={grant.id} className="h-7 w-7 rounded-full bg-gold text-background flex items-center justify-center border-2 border-card text-xs font-bold" title={grant.brokerId || grant.customerId || 'User'}>
                          {(grant.brokerId || grant.customerId || 'A').slice(0, 1).toUpperCase()}
                        </div>
                      ))}
                      {(account.accessGrants?.length ?? 0) > 3 && (
                        <div className="h-7 w-7 rounded-full bg-background text-textSecondary flex items-center justify-center border border-border text-[10px] font-medium ml-1">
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
                          className={account.isDefault ? 'h-8 px-3' : 'h-auto p-0 px-2 text-gold hover:text-gold/80 transition-opacity'}
                          onClick={() => onSetDefaultAccount(account.id)}
                          disabled={account.isDefault || defaultingId === account.id}
                        >
                          {defaultingId === account.id ? 'Saving...' : account.isDefault ? 'Default for sync' : 'Set as default'}
                        </Button>
                        <Button 
                          variant="link" 
                          size="sm" 
                          className="h-auto p-0 px-2 text-gold hover:text-gold/80 transition-opacity"
                          onClick={() => setManagingAccount(account)}
                        >
                          Manage Access &rarr;
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-success bg-success/10 px-2 py-0.5 rounded border border-success/30">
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
                  setRefetchTrigger(t => t + 1);
                  setManagingAccount(null); // close or keep open? maybe keep open, wait, if we keep open, we'd need to refetch the single account. better close to refresh or we can close it. let's just close it.
                }}
                onGrantRemoved={() => {
                  setRefetchTrigger(t => t + 1);
                  setManagingAccount(null); 
                }}
              />
            )}

            <CreateAccountModal 
              open={isCreateModalOpen} 
              onClose={() => setIsCreateModalOpen(false)} 
              onSuccess={() => setRefetchTrigger(t => t + 1)} 
            />

            <EditAccountModal 
              open={!!editingAccount} 
              account={editingAccount}
              onClose={() => setEditingAccount(null)} 
              onSuccess={() => setRefetchTrigger(t => t + 1)} 
            />

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 bg-background">
                <p className="text-sm text-textSecondary">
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