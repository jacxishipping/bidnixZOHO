'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/toast-provider';
import { BrowserlessAuctionFrame } from '@/components/bids/browserless-auction-frame';
import { useLiveBidding } from '@/hooks/useLiveBidding';
import { ApiError, post } from '@/lib/api';
import { BrowserlessViewerSessionSnapshot, buildBrowserlessViewerPrewarmKey, consumeStoredBrowserlessViewerSession, getPendingBrowserlessViewerPrewarm } from '@/lib/browserless-viewer-prewarm';

type CopartBrowserlessViewerSession = BrowserlessViewerSessionSnapshot;

export default function JoinAuctionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [session, setSession] = useState<CopartBrowserlessViewerSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const accountId = searchParams.get('accountId');
  const targetUrl = searchParams.get('targetUrl');
  const lotNumber = searchParams.get('lotNumber');
  const title = useMemo(() => (lotNumber ? `Join Lot #${lotNumber}` : 'Join Auction'), [lotNumber]);
  const prewarmKey = useMemo(
    () => (accountId && targetUrl ? buildBrowserlessViewerPrewarmKey(accountId, targetUrl, lotNumber) : null),
    [accountId, lotNumber, targetUrl],
  );

  const establishSession = useCallback(async () => {
    if (!accountId || !targetUrl) {
      setError('Missing auction account or Copart target URL.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (prewarmKey) {
        const prewarmedSession = consumeStoredBrowserlessViewerSession(prewarmKey);

        if (prewarmedSession) {
          setSession(prewarmedSession);
          return;
        }

        const pendingPrewarm = getPendingBrowserlessViewerPrewarm(prewarmKey);

        if (pendingPrewarm) {
          const resolvedSession = await pendingPrewarm;

          if (resolvedSession) {
            setSession(resolvedSession);
            return;
          }
        }
      }

      const nextSession = await post<CopartBrowserlessViewerSession, { accountId: string; targetUrl: string; lotNumber?: string }>(
        '/auction-accounts/copart-live/browserless-viewer-session',
        lotNumber ? { accountId, targetUrl, lotNumber } : { accountId, targetUrl },
      );

      setSession(nextSession);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Unable to open the Copart join session.');
      throw requestError;
    } finally {
      setLoading(false);
    }
  }, [accountId, lotNumber, prewarmKey, targetUrl]);

  const liveConnection = useLiveBidding(
    session?.vehicleId ? { type: 'vehicle', id: session.vehicleId } : { type: 'dealer', id: session?.dealerId },
    session?.vehicleId ? 'bidUpdate' : 'auctionSyncComplete',
    () => undefined,
  );

  const sessionExpiryState = useMemo(() => {
    if (!session?.cookieExpiresAt) {
      return { expired: false, expiringSoon: false };
    }

    const expiresAt = new Date(session.cookieExpiresAt).getTime();

    if (Number.isNaN(expiresAt)) {
      return { expired: false, expiringSoon: false };
    }

    const msUntilExpiry = expiresAt - Date.now();

    return {
      expired: msUntilExpiry <= 0,
      expiringSoon: msUntilExpiry > 0 && msUntilExpiry <= 5 * 60 * 1000,
    };
  }, [session?.cookieExpiresAt]);

  const refreshAuctionSession = useCallback(async () => {
    const result = await liveConnection.queueAction('refresh live auction session', establishSession);

    if (result.status === 'queued') {
      showToast({
        title: 'Reconnect queued',
        description: 'The auction session refresh will resume automatically when the live connection returns.',
        variant: 'info',
      });
    }
  }, [establishSession, liveConnection, showToast]);

  useEffect(() => {
    void establishSession();
  }, [establishSession]);

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={title}
          description="Open the authenticated Copart tab in a Browserless-backed remote Chromium viewer instead of the HTML replay proxy."
          actions={
            <Button variant="outline" className="gap-2" onClick={() => router.back()}>
              <ArrowLeft className="h-4 w-4" /> Back to live lanes
            </Button>
          }
        />

        {error ? (
          <Card className="p-5 border-danger/30 bg-danger/5">
            <p className="text-sm text-danger flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              {error}
            </p>
          </Card>
        ) : null}

        {loading ? (
          <Card className="p-10 flex items-center justify-center gap-3 text-textSecondary">
            <Loader2 className="h-5 w-5 animate-spin" />
            Establishing Browserless Copart viewer session...
          </Card>
        ) : null}

        {session ? (
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={liveConnection.isConnected ? 'default' : liveConnection.phase === 'reconnecting' || liveConnection.phase === 'connecting' ? 'warning' : 'muted'}>
                    {liveConnection.phase === 'connected'
                      ? 'Realtime connected'
                      : liveConnection.phase === 'reconnecting'
                        ? 'Realtime reconnecting'
                        : liveConnection.phase === 'connecting'
                          ? 'Realtime connecting'
                          : 'Realtime offline'}
                  </Badge>
                  {liveConnection.latencyMs != null ? <Badge tone="muted">Realtime RTT {liveConnection.latencyMs}ms</Badge> : null}
                  {liveConnection.queuedActionCount > 0 ? <Badge tone="warning">{liveConnection.queuedActionCount} queued</Badge> : null}
                  {sessionExpiryState.expired ? <Badge tone="warning">Session expired</Badge> : null}
                  {!sessionExpiryState.expired && sessionExpiryState.expiringSoon ? <Badge tone="warning">Session expiring soon</Badge> : null}
                </div>
                <p className="text-sm text-textSecondary">
                  {liveConnection.lastMessageAt
                    ? `Last realtime signal ${new Date(liveConnection.lastMessageAt).toLocaleTimeString()}`
                    : 'Waiting for live heartbeat before trusting bid updates.'}
                </p>
                {liveConnection.lastError ? <p className="text-sm text-amber-300">{liveConnection.lastError}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={liveConnection.reconnect}>
                  Reconnect realtime
                </Button>
                <Button variant="outline" onClick={() => void refreshAuctionSession()}>
                  Refresh session
                </Button>
              </div>
            </div>
          </Card>
        ) : null}

        {!loading && session ? (
          <BrowserlessAuctionFrame
            viewerDevtoolsPath={session.viewerDevtoolsPath}
            viewerDebuggerVersion={session.viewerDebuggerVersion}
            viewerWebSocketPath={session.viewerWebSocketPath}
            viewerFramePath={session.viewerFramePath}
            viewerInteractionPath={session.viewerInteractionPath}
            viewerStatusPath={session.viewerStatusPath}
            loginMode={session.loginMode}
            cookieExpiresAt={session.cookieExpiresAt}
            connectionPhase={liveConnection.phase}
            latencyMs={liveConnection.latencyMs}
            queuedActionCount={liveConnection.queuedActionCount}
            isSessionStale={sessionExpiryState.expired || sessionExpiryState.expiringSoon || liveConnection.isStale}
            onReconnect={liveConnection.reconnect}
            onRefreshSession={() => void refreshAuctionSession()}
          />
        ) : null}
      </section>
    </AppShell>
  );
}