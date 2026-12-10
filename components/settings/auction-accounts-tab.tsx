'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Play, Trash2 } from 'lucide-react';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import {
  AccountSetupProgress,
  AccountSetupStatus,
} from '@/components/auction-accounts/account-setup-progress';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, get, patch as patchRequest, post } from '@/lib/api';
import { getTotalPages, PaginatedResponse } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import { DEFAULT_PAGE_SIZE } from './settings-shared';
import type {
  AuctionAccount,
  AuctionPlatform,
  CopartRunResult,
  CreateAuctionAccountPayload,
  Dealer,
} from './settings-shared';

const runToneMap: Record<string, 'success' | 'danger' | 'warning' | 'muted'> = {
  success: 'success',
  failed: 'danger',
  running: 'warning',
  'not-run': 'muted',
};

const defaultFormState: CreateAuctionAccountPayload = {
  dealerId: '',
  platform: 'copart',
  email: '',
  password: '',
  status: 'active',
};

const wait = (delayMs: number) => new Promise((resolve) => setTimeout(resolve, delayMs));

export function AuctionAccountsTab() {
  const { showToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);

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
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const [accountsPage, setAccountsPage] = useState(1);
  const [accountsPageSize, setAccountsPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [accountsTotal, setAccountsTotal] = useState(0);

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

  return (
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
                : visibleDealers.length === 0
                  ? currentUser?.role === 'dealer'
                    ? 'No dealership is linked to your account yet. Ask an administrator to create your dealership, then connect your auction account here.'
                    : 'No dealerships exist yet. Create a dealer before adding an auction account.'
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
            onChange={(event) => setFormState((prev) => ({ ...prev, email: event.target.value }))}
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
                  const displayExpiry = runResult?.cookieExpiresAt ?? account.lastSessionExpiresAt;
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
                              {syncSummary.vehiclesCreated + syncSummary.vehiclesUpdated} vehicles ·{' '}
                              {syncSummary.bidsCreated} bids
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
                            disabled={runningId === account.id || account.platform !== 'copart'}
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
  );
}
