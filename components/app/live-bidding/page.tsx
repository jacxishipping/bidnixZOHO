'use client';

import { useCallback, useMemo, useState } from 'react';
import { Activity, CalendarDays, ChevronRight, Radio, RefreshCw } from 'lucide-react';

import { AuctionCalendar } from './auction-calendar';
import { SaleListBrowser } from './sale-list-browser';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SegmentedTabs, type SegmentedTab } from '@/components/ui/segmented-tabs';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { buildCopartAuctionDashboardUrl, buildCopartG2Url } from '@/lib/copart-url';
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
  cookieHeader: string;
  cookies: CopartWebviewSessionCookie[];
};

type CopartWebviewSessionCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None' | 'Default';
};

type DesktopBridge = {
  openAuctionWindow?: (
    url: string,
    cookieHeader?: string,
    options?: { focusAuctionLayout?: boolean; cookies?: CopartWebviewSessionCookie[] },
  ) => Promise<{ opened?: boolean }>;
};

const laneOrder = ['todays-auctions', 'my-bids', 'lots-won'];
const COPART_DESKTOP_DASHBOARD_URL = 'https://www.copart.com/auctionDashboard';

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

const getAuctionIdentifiersFromUrl = (value?: string | null) => {
  if (!value) {
    return null;
  }

  try {
    const parsedUrl = new URL(value, 'https://www.copart.com');
    const auctionId = parsedUrl.searchParams.get('auctionId')?.trim() ?? '';
    const lane = parsedUrl.searchParams.get('lane')?.trim() ?? '';
    const auctionDetails = parsedUrl.searchParams.get('auctionDetails')?.trim() ?? '';

    if (auctionId && lane) {
      return {
        yardNumber: auctionId,
        laneName: lane,
      };
    }

    if (auctionDetails) {
      const separatorIndex = auctionDetails.indexOf('-');

      if (separatorIndex > 0) {
        const yardNumber = auctionDetails.slice(0, separatorIndex).trim();
        const laneName = auctionDetails.slice(separatorIndex + 1).trim();

        if (yardNumber && laneName) {
          return {
            yardNumber,
            laneName,
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
};

const getLiveAuctionTargetUrl = (row: LiveLaneRow) => {
  const yardNumber = row.yardNumber?.trim();
  const laneName = row.laneName?.trim();

  if (yardNumber && laneName) {
    return buildCopartAuctionDashboardUrl(yardNumber, laneName);
  }

  const urlIdentifiers =
    getAuctionIdentifiersFromUrl(row.sourceUrl) ?? getAuctionIdentifiersFromUrl(row.viewListUrl);

  if (!urlIdentifiers?.yardNumber || !urlIdentifiers.laneName) {
    return null;
  }

  return buildCopartAuctionDashboardUrl(urlIdentifiers.yardNumber, urlIdentifiers.laneName);
};

const getDesktopBridge = () =>
  typeof window !== 'undefined'
    ? (window as Window & { jxbiddingDesktop?: DesktopBridge }).jxbiddingDesktop
    : undefined;

export default function LiveBiddingPage() {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [viewingSaleList, setViewingSaleList] = useState<{
    url: string;
    lane: string | null;
    yard: string | null;
  } | null>(null);
  const [joiningRowKey, setJoiningRowKey] = useState<string | null>(null);
  const [joiningLiveAuction, setJoiningLiveAuction] = useState(false);
  const [openingCopartWindow, setOpeningCopartWindow] = useState(false);
  const [preparingLiveAuction, setPreparingLiveAuction] = useState(false);
  const [activeTab, setActiveTab] = useState<'lanes' | 'calendar'>('lanes');

  const { data, loading, error } = useGet<CopartLiveFeed>('/auction-accounts/copart-live', [
    refreshNonce,
  ]);
  const { showToast, showPendingToast } = useToast();
  const accountId = data?.accountId;

  const tabs: SegmentedTab[] = [
    { id: 'lanes', label: 'Live Lanes', icon: <Radio className="h-4 w-4" /> },
    {
      id: 'calendar',
      label: 'Auction Calendar',
      icon: <CalendarDays className="h-4 w-4" />,
    },
  ];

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

  const openSaleList = useCallback(
    (row: LiveLaneRow) => {
      if (!row.viewListUrl) {
        showToast({
          title: 'Auction list unavailable',
          description: 'This auction has not published a vehicle list yet. Refresh and try again.',
          variant: 'info',
        });
        return;
      }

      setViewingSaleList({
        url: row.viewListUrl,
        lane: row.laneName,
        yard: row.yardNumber,
      });
    },
    [showToast],
  );

  const openCalendarSaleList = useCallback(
    (entry: {
      viewListUrl: string | null;
      laneName: string | null;
      yardNumber: string | null;
      saleName: string | null;
    }) => {
      if (!entry.viewListUrl) {
        showToast({
          title: 'Auction list unavailable',
          description:
            'This calendar auction has not published a vehicle list yet. Refresh and try again.',
          variant: 'info',
        });
        return;
      }

      setViewingSaleList({
        url: entry.viewListUrl,
        lane: entry.laneName ?? entry.saleName,
        yard: entry.yardNumber,
      });
    },
    [showToast],
  );

  const prepareLiveAuction = useCallback(async () => {
    if (!accountId) {
      showToast({
        title: 'Copart account not ready',
        description: 'Refresh the auction feed and try again.',
        variant: 'error',
      });
      return;
    }

    setPreparingLiveAuction(true);

    try {
      const result = await post<
        { cookieExpiresAt: string; cookieCount: number },
        { accountId: string }
      >('/auction-accounts/copart-live/ready', { accountId });
      localStorage.setItem(
        `copart-live-ready:${accountId}`,
        JSON.stringify({
          preparedAt: new Date().toISOString(),
          cookieExpiresAt: result.cookieExpiresAt,
        }),
      );
      showToast({
        title: 'Live auction ready',
        description: `Prepared ${result.cookieCount} authenticated Copart cookies for the live auction.`,
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: 'Unable to prepare live auction',
        description: getErrorMessage(error),
        variant: 'error',
      });
    } finally {
      setPreparingLiveAuction(false);
    }
  }, [accountId, showToast]);

  const joinLiveAuction = useCallback(async () => {
    const desktopBridge = getDesktopBridge();

    if (!desktopBridge?.openAuctionWindow) {
      showToast({
        title: 'Desktop app required',
        description: 'Join Live Auctions is available in the JX Bidding desktop app.',
        variant: 'info',
      });
      return;
    }

    if (!accountId) {
      showToast({
        title: 'Copart account not ready',
        description: 'Refresh the auction feed and try again.',
        variant: 'error',
      });
      return;
    }

    setJoiningLiveAuction(true);

    try {
      const targetUrl = buildCopartG2Url();
      const session = await post<CopartWebviewSession, { accountId: string; targetUrl: string }>(
        '/auction-accounts/copart-live/webview-session',
        { accountId, targetUrl },
      );
      const opened = await desktopBridge.openAuctionWindow(targetUrl, session.cookieHeader, {
        focusAuctionLayout: true,
        cookies: session.cookies,
      });

      if (opened?.opened !== true) {
        throw new Error('Unable to open the authenticated Copart auction window.');
      }
    } catch (joinError) {
      showToast({
        title: 'Unable to join live auctions',
        description:
          joinError instanceof Error
            ? joinError.message
            : 'Unable to prepare the Copart desktop session.',
        variant: 'error',
      });
    } finally {
      setJoiningLiveAuction(false);
    }
  }, [accountId, showToast]);

  const openAuthenticatedCopartWindow = useCallback(async () => {
    const desktopBridge = getDesktopBridge();

    if (!desktopBridge?.openAuctionWindow) {
      showToast({
        title: 'Desktop app required',
        description: 'Open Copart is available in the JX Bidding desktop app.',
        variant: 'info',
      });
      return;
    }

    if (!accountId) {
      showToast({
        title: 'Copart account not ready',
        description: 'Refresh the auction feed and try again.',
        variant: 'error',
      });
      return;
    }

    setOpeningCopartWindow(true);

    try {
      const session = await post<CopartWebviewSession, { accountId: string; targetUrl: string }>(
        '/auction-accounts/copart-live/webview-session',
        { accountId, targetUrl: COPART_DESKTOP_DASHBOARD_URL },
      );
      const opened = await desktopBridge.openAuctionWindow(
        COPART_DESKTOP_DASHBOARD_URL,
        session.cookieHeader,
        {
          focusAuctionLayout: true,
          cookies: session.cookies,
        },
      );

      if (opened?.opened !== true) {
        throw new Error('Unable to open the authenticated Copart window.');
      }
    } catch (openError) {
      showToast({
        title: 'Unable to open Copart',
        description:
          openError instanceof Error
            ? openError.message
            : 'Unable to prepare the Copart desktop session.',
        variant: 'error',
      });
    } finally {
      setOpeningCopartWindow(false);
    }
  }, [accountId, showToast]);

  const joinRowAuction = useCallback(
    async (row: LiveLaneRow, rowKey: string) => {
      const desktopBridge = getDesktopBridge();

      if (!desktopBridge?.openAuctionWindow) {
        showToast({
          title: 'Desktop app required',
          description: 'Join Auction is available in the JX Bidding desktop app.',
          variant: 'info',
        });
        return;
      }

      if (!accountId) {
        showToast({
          title: 'Copart account not ready',
          description: 'Refresh the auction feed and try again.',
          variant: 'error',
        });
        return;
      }

      const targetUrl = getLiveAuctionTargetUrl(row);

      if (!targetUrl) {
        showToast({
          title: 'Auction join unavailable',
          description:
            'This row is missing the yard number or lane required to join the live auction.',
          variant: 'info',
        });
        return;
      }

      setJoiningRowKey(rowKey);

      try {
        const session = await post<CopartWebviewSession, { accountId: string; targetUrl: string }>(
          '/auction-accounts/copart-live/webview-session',
          { accountId, targetUrl },
        );
        const opened = await desktopBridge.openAuctionWindow(targetUrl, session.cookieHeader, {
          focusAuctionLayout: true,
          cookies: session.cookies,
        });

        if (opened?.opened !== true) {
          throw new Error('Unable to open the authenticated Copart auction window.');
        }
      } catch (joinError) {
        showToast({
          title: 'Unable to join auction',
          description:
            joinError instanceof Error
              ? joinError.message
              : 'Unable to prepare the Copart desktop session.',
          variant: 'error',
        });
      } finally {
        setJoiningRowKey((currentKey) => (currentKey === rowKey ? null : currentKey));
      }
    },
    [accountId, showToast],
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
          description="Review today's lanes and upcoming vehicle lists before entering the live Copart auction."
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
                variant="outline"
                disabled={preparingLiveAuction}
                onClick={() => void prepareLiveAuction()}
              >
                {preparingLiveAuction ? 'Preparing...' : 'Ready'}
              </Button>
              <Button
                type="button"
                disabled={joiningLiveAuction}
                onClick={() => void joinLiveAuction()}
              >
                {joiningLiveAuction ? 'Joining...' : 'Join Live Auctions'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={openingCopartWindow}
                onClick={() => void openAuthenticatedCopartWindow()}
              >
                {openingCopartWindow ? 'Opening Copart...' : 'Open Copart'}
              </Button>
            </div>
          }
        />

        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={(value) => setActiveTab(value as 'lanes' | 'calendar')}
          ariaLabel="Live auctions views"
        />

        {activeTab === 'calendar' && accountId ? (
          <AuctionCalendar accountId={accountId} onSelectSaleList={openCalendarSaleList} />
        ) : error ? (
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
          <div className="grid gap-5 xl:grid-cols-3">
            {lanes.map((lane) => (
              <Card key={lane.key} className="flex min-h-[340px] flex-col overflow-hidden p-0">
                <div className="bg-primaryLight/40 border-b border-border px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">
                        Copart lane
                      </p>
                      <h2 className="mt-1 text-lg font-semibold text-textPrimary">{lane.label}</h2>
                    </div>
                    <span className="rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold text-textSecondary">
                      {lane.rowCount} {lane.rowCount === 1 ? 'auction' : 'auctions'}
                    </span>
                  </div>
                </div>

                {lane.rows.length ? (
                  <div className="divide-y divide-border">
                    {lane.rows.map((row, index) =>
                      (() => {
                        const rowKey = `${row.vehicleId ?? row.lotNumber}-${row.yardNumber ?? 'yard'}-${row.laneName ?? 'lane'}-${index}`;
                        const targetUrl = getLiveAuctionTargetUrl(row);
                        const isJoiningRow = joiningRowKey === rowKey;

                        return (
                          <div
                            key={rowKey}
                            className="hover:bg-primaryLight/60 flex items-center gap-3 px-5 py-4 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => openSaleList(row)}
                              className="group grid min-w-0 flex-1 grid-cols-[1fr_auto] gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-textPrimary">
                                  {getRowTitle(row)}
                                </p>
                                <p className="mt-1 truncate text-xs text-textSecondary">
                                  {getRowSubtitle(row) || `Lot ${row.lotNumber}`}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-textSecondary">
                                  <span className="rounded border border-border bg-background px-1.5 py-0.5">
                                    {formatAuctionTime(row.auctionDate)}
                                  </span>
                                  <span className="rounded border border-border bg-background px-1.5 py-0.5">
                                    {formatStatus(row.localStatus ?? row.status ?? row.bidStatus)}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 text-right">
                                <span className="text-xs font-semibold text-textSecondary">
                                  {getRowValue(row) ?? 'View lots'}
                                </span>
                                <ChevronRight className="h-4 w-4 text-textSecondary transition-transform group-hover:translate-x-0.5" />
                              </div>
                            </button>
                            <Button
                              type="button"
                              size="sm"
                              variant={targetUrl ? 'primary' : 'outline'}
                              disabled={isJoiningRow}
                              onClick={() => void joinRowAuction(row, rowKey)}
                              className="shrink-0"
                            >
                              {isJoiningRow ? 'Joining...' : 'Join Auction'}
                            </Button>
                          </div>
                        );
                      })(),
                    )}
                  </div>
                ) : (
                  <div className="flex flex-1 items-center justify-center px-5 text-center text-sm text-textSecondary">
                    {lane.emptyMessage ?? 'No auctions are available in this group.'}
                  </div>
                )}
              </Card>
            ))}
          </div>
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
      ) : null}
    </AppShell>
  );
}
