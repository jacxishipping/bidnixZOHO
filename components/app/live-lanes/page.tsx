'use client';

import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ExternalLink, Radio, RefreshCw, List } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { useLiveBidding } from '@/hooks/useLiveBidding';
import { ApiError, post } from '@/lib/api';

type LiveLaneRow = {
  lotNumber: string;
  referenceLabel: string;
  vehicleId: string | null;
  label: string;
  auctionState: 'live-now' | 'later-today' | 'unknown';
  location: string | null;
  auctionDate: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  currentBid: number | null;
  saleTitle: string | null;
  laneName: string | null;
  yardNumber: string | null;
  condition: string | null;
  itemNumbers: string | null;
  viewListUrl: string | null;
};

type LiveLane = {
  key: string;
  label: string;
  rowCount: number;
  emptyMessage: string | null;
  rows: LiveLaneRow[];
};

type DashboardCounter = {
  label: string;
  value: string;
  url: string | null;
};

type CopartLiveFeed = {
  accountId: string;
  dealerId: string;
  accountEmail: string;
  accountName: string | null;
  lastRunStatus: string | null;
  checkedAt: string | null;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  extractedData: string | null;
  dashboardCounters: DashboardCounter[];
  liveNowRows: LiveLaneRow[];
  laterTodayRows: LiveLaneRow[];
  lanes: LiveLane[];
};

const COPART_TEST_VIEWER_URL = 'https://www.copart.com/';

const formatMoney = (value: number | null) => {
  if (value == null) {
    return 'No bid yet';
  }

  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
};

const formatTimestamp = (value: string | null, emptyLabel: string) => {
  if (!value) {
    return emptyLabel;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? emptyLabel : parsed.toLocaleString();
};

const formatSaleLabel = (value: string | null) => {
  if (!value) {
    return 'Sale time pending';
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const buildDashboardAuctionUrl = (
  row: Pick<LiveLaneRow, 'sourceUrl' | 'yardNumber' | 'laneName'>,
) => {
  if (row.sourceUrl?.includes('/auctionWidget/') || row.sourceUrl?.includes('auctionDetails=')) {
    return row.sourceUrl;
  }

  if (row.yardNumber && row.laneName) {
    return `https://www.copart.com/auctionDashboard?auctionDetails=${row.yardNumber}-${row.laneName}`;
  }

  return 'https://www.copart.com/auctionDashboard';
};

const formatConnectionLabel = (phase: ReturnType<typeof useLiveBidding>['phase']) => {
  switch (phase) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting';
    case 'reconnecting':
      return 'Reconnecting';
    case 'error':
      return 'Connection error';
    case 'disconnected':
      return 'Disconnected';
    default:
      return 'Waiting';
  }
};

const getConnectionTone = (phase: ReturnType<typeof useLiveBidding>['phase']) => {
  switch (phase) {
    case 'connected':
      return 'default' as const;
    case 'connecting':
    case 'reconnecting':
      return 'warning' as const;
    default:
      return 'muted' as const;
  }
};

export default function LiveLanesPage() {
  const router = useRouter();
  const [refreshKey, setRefreshKey] = useState(0);
  const [queueingRefresh, setQueueingRefresh] = useState(false);
  const [activeTab, setActiveTab] = useState<'live-now' | 'later-today' | 'all'>('live-now');
  const { showToast } = useToast();
  const prewarmedViewerKeysRef = useRef(new Set<string>());

  const { data, loading, error } = useGet<CopartLiveFeed>(
    `/auction-accounts/copart-live?t=${refreshKey}`,
  );

  // Real-time: auto-refresh when a sync completes for this dealer
  const onSyncComplete = useCallback(() => {
    setRefreshKey((v) => v + 1);
    showToast({
      title: 'Live lanes updated',
      description: 'New auction data received.',
      variant: 'success',
    });
  }, [showToast]);

  const liveConnection = useLiveBidding(
    { type: 'dealer', id: data?.dealerId },
    'auctionSyncComplete',
    onSyncComplete,
  );

  const secondaryLanes = useMemo(
    () =>
      (data?.lanes ?? []).filter(
        (lane) => !['live-right-now', 'later-today', 'my-bids', 'lots-won'].includes(lane.key),
      ),
    [data?.lanes],
  );

  const prewarmViewerSession = useCallback(
    async (payload?: { targetUrl?: string; lotNumber?: string; vehicleId?: string | null }) => {
      if (!data?.accountId) {
        return;
      }

      const nextTargetUrl = payload?.targetUrl ?? COPART_TEST_VIEWER_URL;
      const cacheKey = [data.accountId, nextTargetUrl, payload?.lotNumber ?? ''].join('::');

      if (prewarmedViewerKeysRef.current.has(cacheKey)) {
        return;
      }

      prewarmedViewerKeysRef.current.add(cacheKey);

      try {
        await post<
          { status: 'warming' | 'ready' },
          { accountId: string; targetUrl?: string; lotNumber?: string; vehicleId?: string }
        >('/auction-accounts/copart-live/webview-session/prewarm', {
          accountId: data.accountId,
          targetUrl: nextTargetUrl,
          ...(payload?.lotNumber ? { lotNumber: payload.lotNumber } : {}),
          ...(payload?.vehicleId ? { vehicleId: payload.vehicleId } : {}),
        });
      } catch {
        prewarmedViewerKeysRef.current.delete(cacheKey);
      }
    },
    [data?.accountId],
  );

  useEffect(() => {
    if (!data?.accountId) {
      return;
    }

    const preferredRow = data.liveNowRows[0] ?? data.laterTodayRows[0] ?? null;

    void prewarmViewerSession(
      preferredRow
        ? {
            targetUrl: buildDashboardAuctionUrl(preferredRow),
            lotNumber: preferredRow.lotNumber,
            vehicleId: preferredRow.vehicleId,
          }
        : { targetUrl: COPART_TEST_VIEWER_URL },
    );
  }, [data?.accountId, data?.laterTodayRows, data?.liveNowRows, prewarmViewerSession]);

  const openJoinAuction = (row: LiveLaneRow) => {
    if (!data?.accountId) {
      showToast({
        title: 'Account missing',
        description: 'Could not resolve the Copart account ID.',
        variant: 'error',
      });
      return;
    }

    const targetUrl = buildDashboardAuctionUrl(row);

    const params = new URLSearchParams({
      accountId: data.accountId,
      targetUrl,
      lotNumber: row.lotNumber,
    });

    router.push(`/live-lanes/join?${params.toString()}`);
  };

  const openCopartTestViewer = () => {
    if (!data?.accountId) {
      showToast({
        title: 'Account missing',
        description: 'Could not resolve the Copart account ID.',
        variant: 'error',
      });
      return;
    }

    const params = new URLSearchParams({
      accountId: data.accountId,
      targetUrl: COPART_TEST_VIEWER_URL,
    });

    router.push(`/live-lanes/join?${params.toString()}`);
  };

  const queueSnapshotRefresh = async () => {
    if (!data?.accountId) {
      return;
    }

    const runRefresh = async () => {
      setQueueingRefresh(true);

      try {
        await post(`/auction-accounts/${data.accountId}/copart-session`, {});
        showToast({
          title: 'Copart refresh complete',
          description:
            "The stored cookies, account name, and today's auction lanes were refreshed.",
          variant: 'success',
        });
        setRefreshKey((value) => value + 1);
      } catch (requestError) {
        showToast({
          title: 'Unable to refresh',
          description: requestError instanceof ApiError ? requestError.message : 'Unknown error',
          variant: 'error',
        });
        throw requestError;
      } finally {
        setQueueingRefresh(false);
      }
    };

    const result = await liveConnection.queueAction('refresh Copart snapshot', runRefresh);

    if (result.status === 'queued') {
      showToast({
        title: 'Refresh queued',
        description: 'The Copart refresh will run as soon as the live connection stabilizes.',
        variant: 'info',
      });
    }
  };

  const allAuctionRows = useMemo(() => {
    if (!data) return [];
    return [
      ...data.liveNowRows,
      ...data.laterTodayRows,
      ...secondaryLanes.flatMap((lane) => lane.rows),
    ];
  }, [data, secondaryLanes]);

  const snapshotIsStale = useMemo(() => {
    if (!data?.checkedAt) {
      return false;
    }

    const checkedAt = new Date(data.checkedAt).getTime();

    if (Number.isNaN(checkedAt)) {
      return false;
    }

    return Date.now() - checkedAt > 2 * 60 * 1000;
  }, [data?.checkedAt]);

  const renderAuctionTable = (rows: LiveLaneRow[], emptyMessage: string) => (
    <div className="overflow-x-auto">
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-textSecondary">{emptyMessage}</p>
      ) : (
        <table className="w-full min-w-[800px] border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              {[
                'Lot #',
                'Vehicle',
                'Status',
                'Sale Time',
                'Lane',
                'Location',
                'Current Bid',
                'Actions',
              ].map((h) => (
                <th
                  key={h}
                  className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={`${row.lotNumber}-${i}`}
                className="transition-colors hover:bg-background/70"
              >
                <td className="border-b border-border px-3 py-3 font-mono text-xs text-textSecondary">
                  {row.lotNumber}
                </td>
                <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                  {row.label}
                </td>
                <td className="border-b border-border px-3 py-3">
                  <Badge tone={row.auctionState === 'live-now' ? 'default' : 'warning'}>
                    {row.auctionState === 'live-now'
                      ? 'Live'
                      : row.auctionState === 'later-today'
                        ? 'Later'
                        : 'Today'}
                  </Badge>
                </td>
                <td className="border-b border-border px-3 py-3 text-textSecondary">
                  {formatSaleLabel(row.auctionDate)}
                </td>
                <td className="border-b border-border px-3 py-3 text-textSecondary">
                  {row.laneName || '—'}
                </td>
                <td className="border-b border-border px-3 py-3 text-textSecondary">
                  {row.location || '—'}
                </td>
                <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                  {formatMoney(row.currentBid)}
                </td>
                <td className="border-b border-border px-3 py-3">
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      onMouseEnter={() =>
                        void prewarmViewerSession({
                          targetUrl: buildDashboardAuctionUrl(row),
                          lotNumber: row.lotNumber,
                          vehicleId: row.vehicleId,
                        })
                      }
                      onFocus={() =>
                        void prewarmViewerSession({
                          targetUrl: buildDashboardAuctionUrl(row),
                          lotNumber: row.lotNumber,
                          vehicleId: row.vehicleId,
                        })
                      }
                      onClick={() => openJoinAuction(row)}
                      className="gap-1.5"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Join
                    </Button>
                    {row.viewListUrl ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          router.push(
                            `/live-lanes/view-list?url=${encodeURIComponent(row.viewListUrl!)}&accountId=${data?.accountId}`,
                          )
                        }
                        className="gap-1.5 whitespace-nowrap"
                      >
                        <List className="h-3.5 w-3.5" /> View List
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Live Lanes"
          description="Review the stored Copart auction feed, see what is live right now versus later today, and open a dedicated join page only when you need to enter the auction."
          actions={
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                className="gap-2"
                onMouseEnter={() =>
                  void prewarmViewerSession({ targetUrl: COPART_TEST_VIEWER_URL })
                }
                onFocus={() => void prewarmViewerSession({ targetUrl: COPART_TEST_VIEWER_URL })}
                onClick={openCopartTestViewer}
                disabled={!data?.accountId}
              >
                <ExternalLink className="h-4 w-4" /> Open Copart test viewer
              </Button>
              <Button
                variant="outline"
                className="gap-2"
                onClick={() => setRefreshKey((value) => value + 1)}
              >
                <RefreshCw className="h-4 w-4" /> Reload feed
              </Button>
              <Button
                className="gap-2"
                onClick={queueSnapshotRefresh}
                disabled={!data?.accountId || queueingRefresh}
              >
                <Radio className="h-4 w-4" />{' '}
                {queueingRefresh ? 'Refreshing...' : 'Refresh from Copart'}
              </Button>
            </div>
          }
        />

        {error ? (
          <Card className="border-danger/30 bg-danger/5 p-5">
            <p className="text-danger flex items-center gap-2 text-sm">
              <AlertCircle className="h-4 w-4" />
              {error}
            </p>
          </Card>
        ) : null}

        {!loading && !error && !data ? (
          <Card className="p-8 text-center text-textSecondary">
            No Copart live-lane data is available yet. Link an auction account first, then refresh
            the Copart snapshot.
          </Card>
        ) : null}

        {data ? (
          <Card className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={getConnectionTone(liveConnection.phase)}>
                    {formatConnectionLabel(liveConnection.phase)}
                  </Badge>
                  {liveConnection.latencyMs != null ? (
                    <Badge tone="muted">{liveConnection.latencyMs}ms latency</Badge>
                  ) : null}
                  {liveConnection.isStale ? <Badge tone="warning">Realtime stale</Badge> : null}
                  {snapshotIsStale ? <Badge tone="warning">Snapshot aging</Badge> : null}
                  {liveConnection.queuedActionCount > 0 ? (
                    <Badge tone="warning">{liveConnection.queuedActionCount} queued</Badge>
                  ) : null}
                </div>
                <p className="text-sm text-textSecondary">
                  {liveConnection.lastMessageAt
                    ? `Last realtime signal ${formatTimestamp(liveConnection.lastMessageAt, 'just now')}`
                    : 'Waiting for the first realtime heartbeat from the live bidding gateway.'}
                </p>
                {liveConnection.lastError ? (
                  <p className="text-sm text-amber-300">{liveConnection.lastError}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={liveConnection.reconnect}
                  disabled={liveConnection.phase === 'connecting'}
                >
                  Reconnect realtime
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void liveConnection.flushQueuedActions()}
                  disabled={!liveConnection.isConnected || liveConnection.queuedActionCount === 0}
                >
                  Flush queued actions
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {data ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Today&apos;s Auctions</h2>
                <p className="mt-1 text-sm text-textSecondary">
                  {data.accountName || data.accountEmail} · {allAuctionRows.length} lots · Last sync{' '}
                  {formatTimestamp(data.checkedAt, 'never')}
                </p>
              </div>
            </div>

            {allAuctionRows.length === 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-background px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-textPrimary">
                    No live lanes are available right now.
                  </p>
                  <p className="text-sm text-textSecondary">
                    Open Copart directly in the secure proxy viewer to test the live-lane viewing
                    flow anyway.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="gap-2"
                  onMouseEnter={() =>
                    void prewarmViewerSession({ targetUrl: COPART_TEST_VIEWER_URL })
                  }
                  onFocus={() => void prewarmViewerSession({ targetUrl: COPART_TEST_VIEWER_URL })}
                  onClick={openCopartTestViewer}
                >
                  <ExternalLink className="h-4 w-4" /> Open Copart.com
                </Button>
              </div>
            ) : null}

            <div className="flex gap-1 rounded-lg border border-border bg-card p-1">
              {[
                { key: 'live-now' as const, label: 'Live Now', count: data.liveNowRows.length },
                {
                  key: 'later-today' as const,
                  label: 'Later Today',
                  count: data.laterTodayRows.length,
                },
                { key: 'all' as const, label: 'All Auctions', count: allAuctionRows.length },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === tab.key
                      ? 'bg-gold/10 text-gold'
                      : 'text-textSecondary hover:bg-background hover:text-textPrimary'
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-xs ${activeTab === tab.key ? 'bg-gold/20 text-gold' : 'bg-border text-textSecondary'}`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {activeTab === 'live-now' &&
              renderAuctionTable(data.liveNowRows, 'No Copart auctions are live right now.')}
            {activeTab === 'later-today' &&
              renderAuctionTable(
                data.laterTodayRows,
                'No later auctions detected in the saved snapshot.',
              )}
            {activeTab === 'all' &&
              renderAuctionTable(allAuctionRows, 'No auctions found. Try refreshing from Copart.')}
          </Card>
        ) : null}
      </section>
    </AppShell>
  );
}
