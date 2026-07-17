'use client';

import { useCallback, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ChevronRight, Radio, RefreshCw, X, Loader2 } from 'lucide-react';

import { WebProxyAuctionFrame } from '@/components/bids/web-proxy-auction-frame';
import { SaleListBrowser } from './sale-list-browser';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import {
  buildCopartAuctionDashboardUrl,
  buildCopartG2Url,
  buildCopartLotUrl,
  normalizeCopartTargetUrl,
} from '@/lib/copart-url';
import { cn } from '@/lib/utils';
import { useToast } from '@/components/ui/toast-provider';

type DashboardCounter = {
  label: string;
  value: string;
  url: string | null;
};

type LiveLaneRow = {
  lotNumber: string;
  vehicleId: string | null;
  label: string;
  location: string | null;
  auctionDate: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  viewListUrl: string | null;
  currentBid: number | null;
  myMaxBid: number | null;
  invoiceAmount: number | null;
  bidStatus: string | null;
  paymentStatus: string | null;
  status: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  titleCode: string | null;
  saleTitle: string | null;
  sellerName: string | null;
  sellerHighlights: string[];
  estimatedValue: number | null;
  localStatus: string | null;
  latestTrackedBid: number | null;
  yardNumber: string | null;
  laneName: string | null;
  auctionState?: 'live-now' | 'later-today' | 'unknown';
};

type LiveLane = {
  key: string;
  label: string;
  rowCount: number;
  emptyMessage: string | null;
  rows: LiveLaneRow[];
};

type CopartLiveFeed = {
  accountId: string;
  dealerId: string;
  lastRunStatus: string | null;
  checkedAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  extractedData: string | null;
  dashboardCounters: DashboardCounter[];
  liveNowRows: LiveLaneRow[];
  lanes: LiveLane[];
};

type CopartWebviewSession = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  upstreamReferer: string | null;
  proxySessionId: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  cookieHeader: string;
  yardNumber: string | null;
  lane: string | null;
};

type CopartMobileBidValidationResult = {
  accountId: string;
  vehicleId: string | null;
  lotNumber: string;
  amount: number;
  allowed: boolean;
  message: string;
  maxAllowedAmount: number | null;
  remainingDailyBids: number | null;
};

type DesktopBridge = {
  openAuctionWindow?: (
    url: string,
    cookieHeader?: string,
    options?: { focusAuctionLayout?: boolean },
  ) => Promise<{ opened?: boolean }>;
};

const laneOrder = ['todays-auctions', 'my-bids', 'lots-won'];

const formatMoney = (value: number | null) => {
  if (value == null) {
    return null;
  }

  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
};

const formatAuctionTime = (value?: string | null) => {
  if (!value) {
    return 'TBD';
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return 'TBD';
  }

  return parsed.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
};

const formatStatus = (value?: string | null) =>
  value ? value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : 'Pending';

const getRowTitle = (row: LiveLaneRow) =>
  [row.year, row.make, row.model].filter(Boolean).join(' ') || row.label || `Lot ${row.lotNumber}`;

const getRowSubtitle = (row: LiveLaneRow) =>
  [row.saleTitle, row.location, row.laneName].filter(Boolean).join(' | ');

const getRowValue = (row: LiveLaneRow) =>
  formatMoney(row.currentBid ?? row.latestTrackedBid ?? row.estimatedValue ?? row.invoiceAmount);

const extractAuctionDetailsFromUrl = (urlValue?: string | null) => {
  const rawUrl = urlValue?.trim();

  if (!rawUrl) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl, 'https://www.copart.com');
    const auctionDetails = parsed.searchParams.get('auctionDetails')?.trim() ?? '';

    if (auctionDetails) {
      const separatorIndex = auctionDetails.indexOf('-');

      if (separatorIndex > 0 && separatorIndex < auctionDetails.length - 1) {
        const yardNumber = auctionDetails.slice(0, separatorIndex).trim();
        const laneName = auctionDetails.slice(separatorIndex + 1).trim();

        if (yardNumber && laneName) {
          return { yardNumber, laneName };
        }
      }
    }

    const auctionId = parsed.searchParams.get('auctionId')?.trim() ?? '';
    const lane = parsed.searchParams.get('lane')?.trim() ?? '';

    if (auctionId && lane) {
      return {
        yardNumber: auctionId,
        laneName: lane,
      };
    }

    const loginTokenMatch = parsed.pathname.match(/\/g2\/api\/v1\/buyer\/login\/([^/?#]+)/i);

    if (loginTokenMatch) {
      const token = decodeURIComponent(loginTokenMatch[1] ?? '').trim();
      const parsedToken = token.match(/^COPART(\d+)([A-Za-z][A-Za-z0-9-]*)$/i);

      if (parsedToken) {
        return {
          yardNumber: parsedToken[1],
          laneName: parsedToken[2],
        };
      }
    }
  } catch {
    // Ignore malformed URLs.
  }

  return null;
};

const resolveAuctionDetailsForRow = (row: LiveLaneRow) => {
  let yardNumber = row.yardNumber?.trim() ?? '';
  let laneName = row.laneName?.trim() ?? '';

  for (const source of [row.sourceUrl, row.viewListUrl]) {
    if (yardNumber && laneName) {
      break;
    }

    const parsed = extractAuctionDetailsFromUrl(source);

    if (!parsed) {
      continue;
    }

    if (!yardNumber) {
      yardNumber = parsed.yardNumber;
    }

    if (!laneName) {
      laneName = parsed.laneName;
    }
  }

  if (!yardNumber || !laneName) {
    return null;
  }

  return { yardNumber, laneName };
};

const buildRowTargetUrl = (row: LiveLaneRow) =>
  normalizeCopartTargetUrl(
    row.sourceUrl ??
      (row.yardNumber && row.laneName
        ? buildCopartAuctionDashboardUrl(row.yardNumber, row.laneName)
        : buildCopartLotUrl(row.lotNumber)),
    row.lotNumber,
    {
      preferG2Auction: false,
      yardNumber: row.yardNumber,
      laneName: row.laneName,
    },
  );

const buildLaneJoinTargetUrl = (row: LiveLaneRow) => {
  const auctionDetails = resolveAuctionDetailsForRow(row);

  if (!auctionDetails) {
    return null;
  }

  return buildCopartAuctionDashboardUrl(auctionDetails.yardNumber, auctionDetails.laneName);
};

const getDesktopBridge = () =>
  typeof window !== 'undefined'
    ? (window as Window & { jxbiddingDesktop?: DesktopBridge }).jxbiddingDesktop
    : undefined;

export default function LiveBiddingPage() {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [activeLaneKey, setActiveLaneKey] = useState('todays-auctions');
  const [selectedRow, setSelectedRow] = useState<LiveLaneRow | null>(null);
  const [viewingSaleList, setViewingSaleList] = useState<{
    url: string;
    lane: string | null;
    yard: string | null;
  } | null>(null);
  const [secureSession, setSecureSession] = useState<CopartWebviewSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const { data, loading, error } = useGet<CopartLiveFeed>('/auction-accounts/copart-live', [
    refreshNonce,
  ]);
  const { showToast, showPendingToast } = useToast();
  const accountId = data?.accountId;

  const getErrorMessage = (err: unknown) => {
    try {
      if (err && typeof err === 'object') {
        const anyErr = err as Record<string, unknown>;

        // Axios-style response payload
        if (anyErr.response && typeof anyErr.response === 'object') {
          const resp = anyErr.response as Record<string, unknown>;
          const maybeMsg = resp?.['data'] && (resp['data'] as any)?.message;
          return (maybeMsg as string) || (anyErr['message'] as string) || String(err);
        }

        // Generic Error-like object
        if (typeof anyErr.message === 'string') {
          return anyErr.message as string;
        }
      }

      return String(err ?? 'Unknown error');
    } catch (_) {
      return String(err ?? 'Unknown error');
    }
  };

  const lanes = useMemo(
    () =>
      [...(data?.lanes ?? [])].sort(
        (left, right) => laneOrder.indexOf(left.key) - laneOrder.indexOf(right.key),
      ),
    [data?.lanes],
  );

  const activeLane = useMemo(() => {
    if (lanes.length === 0) {
      return null;
    }

    return lanes.find((lane) => lane.key === activeLaneKey) ?? lanes[0];
  }, [activeLaneKey, lanes]);

  const selectedTargetUrl = useMemo(
    () => (selectedRow ? buildRowTargetUrl(selectedRow) : null),
    [selectedRow],
  );

  const refreshFeed = useCallback(() => {
    setRefreshNonce((current) => current + 1);
  }, []);

  const runRefreshSync = useCallback(async () => {
    if (!accountId) {
      showToast({
        title: 'Copart account not ready',
        description: 'Unable to run refresh because the account is not loaded yet.',
        variant: 'error',
      });
      return;
    }

    setRefreshing(true);
    const dismissPending = showPendingToast(
      'Refreshing Live Auctions',
      'Running Copart sync and loading the latest lanes...',
    );

    try {
      await post(`/auction-accounts/${accountId}/copart-session`, {});
      refreshFeed();
      dismissPending();
      showToast({
        title: 'Live auctions refreshed',
        description: 'Latest Copart lane snapshot loaded successfully.',
        variant: 'success',
      });
    } catch (err) {
      dismissPending();
      showToast({
        title: 'Refresh failed',
        description: getErrorMessage(err),
        variant: 'error',
      });
      refreshFeed();
    } finally {
      setRefreshing(false);
    }
  }, [accountId, refreshFeed, showPendingToast, showToast]);

  const closeSaleList = useCallback(() => {
    setViewingSaleList(null);
  }, []);

  const closeAuction = useCallback(() => {
    setSelectedRow(null);
    setSecureSession(null);
    setSessionError(null);
    setSessionLoading(false);
  }, []);

  const openSecureAuction = useCallback(
    async (row: LiveLaneRow, options?: { targetUrlOverride?: string }) => {
      // Intercept 'later-today' clicks to show the internal lot list instead of the idle waiting room
      if (row.auctionState === 'later-today' && row.viewListUrl) {
        setViewingSaleList({
          url: row.viewListUrl,
          lane: row.laneName,
          yard: row.yardNumber,
        });
        return;
      }

      setSelectedRow(row);
      setSecureSession(null);

      if (!accountId) {
        setSessionError(
          'The Copart account context is not ready. Refresh the live lane and try again.',
        );
        return;
      }
      const desktopBridge = getDesktopBridge();
      if (!desktopBridge?.openAuctionWindow) {
        showToast({
          title: 'Desktop bridge unavailable',
          description: 'Run the desktop shell to open secure Copart windows.',
          variant: 'error',
        });
        return;
      }

      setSessionError(null);
      setSessionLoading(true);

      try {
        const targetUrl = options?.targetUrlOverride || buildRowTargetUrl(row);
        const resolvedAuctionDetails = options?.targetUrlOverride
          ? resolveAuctionDetailsForRow(row)
          : null;
        console.info('[desktop-join] requesting secure session', {
          accountId,
          lotNumber: row.lotNumber,
          yardNumber: row.yardNumber,
          laneName: row.laneName,
          targetHost: new URL(targetUrl).hostname,
        });

        const session = await post<
          CopartWebviewSession,
          {
            accountId: string;
            vehicleId?: string;
            lotNumber?: string;
            targetUrl?: string;
            yardNumber?: string;
            lane?: string;
          }
        >('/auction-accounts/copart-live/webview-session', {
          accountId,
          ...(row.vehicleId ? { vehicleId: row.vehicleId } : {}),
          lotNumber: row.lotNumber,
          targetUrl,
          ...(resolvedAuctionDetails?.yardNumber
            ? { yardNumber: resolvedAuctionDetails.yardNumber }
            : row.yardNumber
              ? { yardNumber: row.yardNumber }
              : {}),
          ...(resolvedAuctionDetails?.laneName
            ? { lane: resolvedAuctionDetails.laneName }
            : row.laneName
              ? { lane: row.laneName }
              : {}),
        });

        setSecureSession(session);

        console.info('[desktop-join] secure session created', {
          accountId: session.accountId,
          proxySessionId: session.proxySessionId,
          loginMode: session.loginMode,
          cookieHeaderPresent: Boolean(session.cookieHeader),
        });

        const isLaneUrlJoin = Boolean(options?.targetUrlOverride);
        const resolvedTargetUrl = isLaneUrlJoin ? targetUrl : session.targetUrl || targetUrl;
        const opened = await desktopBridge.openAuctionWindow(
          resolvedTargetUrl,
          session.cookieHeader,
          { focusAuctionLayout: isLaneUrlJoin },
        );
        console.info('[desktop-join] desktop openAuctionWindow response', opened);

        if (opened?.opened !== true) {
          throw new Error('Unable to open the secure Copart lane in a new desktop window.');
        }
      } catch (openError) {
        console.error('[desktop-join] openSecureAuction failed', openError);
        setSessionError(
          openError instanceof Error
            ? openError.message
            : 'Unable to prepare the secure Copart desktop session.',
        );
      } finally {
        setSessionLoading(false);
      }
    },
    [accountId],
  );

  const validateJoin = useCallback(
    async (targetUrl: string) => {
      if (!accountId || !selectedRow?.lotNumber) {
        return {
          allowed: false,
          message:
            'The selected Copart lane is missing the account or lot context needed to validate this join.',
        };
      }

      const validation = await post<
        CopartMobileBidValidationResult,
        {
          accountId: string;
          vehicleId?: string;
          lotNumber: string;
          amount: number;
          targetUrl?: string;
        }
      >('/auction-accounts/copart-live/bid-check', {
        accountId,
        ...(selectedRow.vehicleId ? { vehicleId: selectedRow.vehicleId } : {}),
        lotNumber: selectedRow.lotNumber,
        amount: 0,
        targetUrl,
      });

      return {
        allowed: validation.allowed,
        message: validation.message,
      };
    },
    [accountId, selectedRow],
  );

  const checkedLabel = data?.checkedAt
    ? `Synced ${new Date(data.checkedAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : 'Sync status unavailable';

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Live Auctions"
          description="Open active Copart lanes in a secure desktop view and join the matched yard/lane using the same validation path as mobile."
          badge={{ label: checkedLabel, tone: data?.loginMode === 'fresh' ? 'warning' : 'success' }}
          actions={
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={refreshing}
                onClick={() => void runRefreshSync()}
                className="gap-2"
              >
                <RefreshCw className={cn('h-4 w-4', refreshing ? 'animate-spin' : '')} />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={testLoading}
                onClick={async () => {
                  if (!accountId) {
                    showToast({
                      title: 'Copart account not ready',
                      description: 'Refresh the live lane and try again.',
                      variant: 'error',
                    });
                    return;
                  }

                  const desktopBridge = getDesktopBridge();
                  if (!desktopBridge?.openAuctionWindow) {
                    showToast({
                      title: 'Desktop bridge unavailable',
                      description: 'Run the desktop shell to use this feature.',
                      variant: 'error',
                    });
                    return;
                  }

                  const dismissPending = showPendingToast(
                    'Opening Copart',
                    'Preparing secure desktop session...',
                  );

                  try {
                    setTestLoading(true);
                    setSessionLoading(true);

                    const target = 'https://www.copart.com/';
                    const session = await post<any, { accountId: string; targetUrl: string }>(
                      '/auction-accounts/copart-live/webview-session',
                      {
                        accountId,
                        targetUrl: target,
                      },
                    );

                    console.info('[desktop-join] test secure session created', {
                      accountId: session?.accountId,
                      proxySessionId: session?.proxySessionId,
                      cookieHeaderPresent: Boolean(session?.cookieHeader),
                    });

                    // Rather than passing a reverse proxied URL, pass the exact literal URL
                    // since we bypass everything through the Desktop chromium layer natively.
                    // We must pass along the session cookies to the desktop app securely.
                    const opened = await desktopBridge.openAuctionWindow(
                      target,
                      session.cookieHeader,
                    );
                    if (opened?.opened === true) {
                      dismissPending();
                      showToast({
                        title: 'Window opened',
                        description: 'Copart loaded in desktop window.',
                        variant: 'success',
                      });
                    } else {
                      dismissPending();
                      showToast({
                        title: 'Open failed',
                        description: 'Desktop window could not be opened.',
                        variant: 'error',
                      });
                    }
                  } catch (err) {
                    console.error('Test open failed', err);
                    dismissPending();
                    const msg = getErrorMessage(err);
                    showToast({
                      title: 'Error',
                      description: `Unable to open test Copart window: ${msg}`,
                      variant: 'error',
                    });
                  } finally {
                    setSessionLoading(false);
                    setTestLoading(false);
                  }
                }}
                className="gap-2"
              >
                {testLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Test Copart'}
              </Button>
            </div>
          }
        />

        {error ? (
          <ApiFallback title="Unable to load Copart live lane" message={error} />
        ) : loading ? (
          <Card className="flex min-h-[280px] items-center justify-center p-8">
            <div className="flex items-center gap-3 text-sm font-medium text-textSecondary">
              <Activity className="h-5 w-5 animate-spin text-gold" />
              Loading Copart live lanes...
            </div>
          </Card>
        ) : lanes.length === 0 ? (
          <Card className="p-8 text-center">
            <Radio className="mx-auto mb-3 h-8 w-8 text-textSecondary" />
            <h2 className="text-lg font-semibold text-textPrimary">No live lane snapshot yet</h2>
            <p className="mt-1 text-sm text-textSecondary">
              Refresh a connected Copart account and today&apos;s live lanes will appear here.
            </p>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {lanes.map((lane) => (
                <button
                  key={lane.key}
                  type="button"
                  onClick={() => setActiveLaneKey(lane.key)}
                  className={cn(
                    'rounded-lg border px-4 py-2 text-sm font-semibold transition-colors',
                    activeLane?.key === lane.key
                      ? 'bg-primaryLight border-gold text-textPrimary'
                      : 'border-border bg-card text-textSecondary hover:text-textPrimary',
                  )}
                >
                  {lane.label} ({lane.rowCount})
                </button>
              ))}
            </div>

            <Card className="overflow-hidden">
              {activeLane?.rows.length ? (
                <div className="divide-y divide-border">
                  {activeLane.rows.map((row, index) => {
                    const laneJoinTargetUrl = buildLaneJoinTargetUrl(row);

                    return (
                      <div
                        key={`${row.vehicleId ?? row.lotNumber}-${row.yardNumber ?? 'yard'}-${row.laneName ?? 'lane'}-${index}`}
                        onClick={() =>
                          void openSecureAuction(row, {
                            targetUrlOverride: laneJoinTargetUrl ?? undefined,
                          })
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            void openSecureAuction(row, {
                              targetUrlOverride: laneJoinTargetUrl ?? undefined,
                            });
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        className="hover:bg-primaryLight/60 grid w-full grid-cols-[96px_1fr_auto] items-center gap-4 px-5 py-4 text-left transition-colors"
                      >
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-textSecondary">
                            Sale Time
                          </p>
                          <p className="mt-1 text-sm font-bold text-textPrimary">
                            {formatAuctionTime(row.auctionDate)}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-base font-semibold text-textPrimary">
                            {getRowTitle(row)}
                          </p>
                          <p className="mt-1 truncate text-sm text-textSecondary">
                            {getRowSubtitle(row) || `Lot ${row.lotNumber}`}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2 text-xs text-textSecondary">
                            <span className="rounded-full border border-border bg-background px-2 py-1">
                              Lot {row.lotNumber}
                            </span>
                            {row.yardNumber || row.laneName ? (
                              <span className="rounded-full border border-border bg-background px-2 py-1">
                                {[row.yardNumber, row.laneName].filter(Boolean).join(' / ')}
                              </span>
                            ) : null}
                            <span className="rounded-full border border-border bg-background px-2 py-1">
                              {formatStatus(row.localStatus ?? row.status ?? row.bidStatus)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-sm font-bold text-textPrimary">
                              {getRowValue(row) ?? 'Open'}
                            </p>
                            <p className="text-xs text-textSecondary">Open lane</p>
                          </div>
                          {laneJoinTargetUrl ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 whitespace-nowrap"
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void openSecureAuction(row, {
                                  targetUrlOverride: laneJoinTargetUrl,
                                });
                              }}
                            >
                              Join Lane URL
                            </Button>
                          ) : null}
                          <ChevronRight className="h-5 w-5 text-textSecondary" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center text-sm text-textSecondary">
                  {activeLane?.emptyMessage ?? 'No lots are available in this lane.'}
                </div>
              )}
            </Card>
          </>
        )}
      </div>

      {viewingSaleList && accountId ? (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm sm:p-5">
          <div className="mx-auto flex h-full max-w-7xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl">
            <SaleListBrowser
              accountId={accountId}
              viewListUrl={viewingSaleList.url}
              laneName={viewingSaleList.lane}
              yardNumber={viewingSaleList.yard}
              onBack={closeSaleList}
            />
          </div>
        </div>
      ) : selectedRow ? (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm">
          <div className="flex h-full flex-col bg-background">
            <div className="flex items-center justify-between gap-4 border-b border-border bg-card px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold">
                  Secure desktop lane
                </p>
                <h2 className="truncate text-xl font-bold text-textPrimary">
                  {getRowTitle(selectedRow)}
                </h2>
                <p className="truncate text-sm text-textSecondary">
                  {selectedRow.yardNumber || selectedRow.laneName
                    ? [selectedRow.yardNumber, selectedRow.laneName].filter(Boolean).join(' / ')
                    : `Lot ${selectedRow.lotNumber}`}
                </p>
              </div>
              <Button type="button" variant="outline" onClick={closeAuction} className="gap-2">
                <X className="h-4 w-4" /> Close
              </Button>
            </div>

            <div className="min-h-0 flex-1 p-4">
              {sessionLoading ? (
                <Card className="flex h-full items-center justify-center">
                  <div className="flex items-center gap-3 text-sm font-medium text-textSecondary">
                    <Activity className="h-5 w-5 animate-spin text-gold" />
                    Preparing secure Copart desktop session...
                  </div>
                </Card>
              ) : sessionError ? (
                <Card className="flex h-full items-center justify-center p-8">
                  <div className="max-w-md text-center">
                    <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-red-500" />
                    <h3 className="text-lg font-semibold text-textPrimary">
                      Secure lane unavailable
                    </h3>
                    <p className="mt-2 text-sm text-textSecondary">{sessionError}</p>
                    <div className="mt-5 flex justify-center gap-2">
                      <Button type="button" onClick={() => void openSecureAuction(selectedRow)}>
                        Retry
                      </Button>
                      <Button type="button" variant="outline" onClick={closeAuction}>
                        Close
                      </Button>
                    </div>
                  </div>
                </Card>
              ) : secureSession && selectedTargetUrl ? (
                <WebProxyAuctionFrame
                  proxySessionId={secureSession.proxySessionId}
                  targetUrl={secureSession.targetUrl || selectedTargetUrl}
                  upstreamReferer={secureSession.upstreamReferer}
                  cookieHeader={secureSession.cookieHeader}
                  lotNumber={selectedRow.lotNumber}
                  vehicleId={selectedRow.vehicleId}
                  yardNumber={secureSession.yardNumber ?? selectedRow.yardNumber}
                  laneName={secureSession.lane ?? selectedRow.laneName}
                  loginMode={secureSession.loginMode}
                  cookieExpiresAt={secureSession.cookieExpiresAt}
                  onRefreshSession={() => void openSecureAuction(selectedRow)}
                  onValidateJoin={validateJoin}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
