'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Wifi, WifiOff } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

interface BrowserlessAuctionFrameProps {
  viewerDevtoolsPath: string;
  viewerDebuggerVersion: string;
  viewerWebSocketPath: string;
  viewerFramePath: string;
  viewerInteractionPath: string;
  viewerStatusPath: string;
  accountEmail?: string | null;
  loginMode?: 'cached' | 'fresh';
  cookieExpiresAt?: string | null;
  connectionPhase?: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';
  latencyMs?: number | null;
  queuedActionCount?: number;
  isSessionStale?: boolean;
  onReconnect?: () => void;
  onRefreshSession?: () => void;
}

const formatCookieExpiry = (value?: string | null) => {
  if (!value) {
    return 'Session expiry unavailable';
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return 'Session expiry unavailable';
  }

  return `Cookies expire ${parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

export function BrowserlessAuctionFrame({
  viewerDevtoolsPath,
  viewerDebuggerVersion,
  viewerWebSocketPath,
  viewerFramePath,
  viewerInteractionPath,
  viewerStatusPath,
  accountEmail,
  loginMode,
  cookieExpiresAt,
  connectionPhase = 'connected',
  latencyMs = null,
  queuedActionCount = 0,
  isSessionStale = false,
  onReconnect,
  onRefreshSession,
}: BrowserlessAuctionFrameProps) {
  const [viewerOrigin, setViewerOrigin] = useState<string | null>(null);
  const [hasLoadedFrame, setHasLoadedFrame] = useState(false);
  const [naturalFrameSize, setNaturalFrameSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [frameAgeMs, setFrameAgeMs] = useState<number | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const wheelLockRef = useRef(false);

  useEffect(() => {
    setViewerOrigin(window.location.host);
  }, []);

  useEffect(() => {
    setHasLoadedFrame(false);
    setNaturalFrameSize(null);
    setFrameAgeMs(null);
  }, [viewerFramePath]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setFrameAgeMs((current) => (typeof current === 'number' ? current + 250 : current));
    }, 250);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    const source = new EventSource(viewerStatusPath, { withCredentials: true });

    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as { latestFrameAtMs?: number | null };
        const latestFrameAtMs =
          typeof payload.latestFrameAtMs === 'number' ? payload.latestFrameAtMs : null;
        if (latestFrameAtMs != null) {
          setHasLoadedFrame(true);
        }
        setFrameAgeMs(latestFrameAtMs == null ? null : Math.max(0, Date.now() - latestFrameAtMs));
      } catch {
        setFrameAgeMs(null);
      }
    };

    source.onerror = () => {
      setFrameAgeMs(null);
    };

    return () => {
      source.close();
    };
  }, [viewerStatusPath]);

  const viewerUrl = useMemo(() => {
    if (!viewerOrigin) {
      return null;
    }

    const websocketTarget = encodeURIComponent(`${viewerOrigin}${viewerWebSocketPath}`);
    const websocketParam = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${viewerDevtoolsPath}?${websocketParam}=${websocketTarget}`;
  }, [viewerDebuggerVersion, viewerDevtoolsPath, viewerOrigin, viewerWebSocketPath]);

  const sendInteraction = async (payload: Record<string, number | string>) => {
    await fetch(viewerInteractionPath, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
  };

  const mapPointerEvent = (event: React.MouseEvent<HTMLDivElement>) => {
    const image = imageRef.current;

    if (!image || !naturalFrameSize || !image.clientWidth || !image.clientHeight) {
      return null;
    }

    const rect = image.getBoundingClientRect();
    const scaleX = naturalFrameSize.width / rect.width;
    const scaleY = naturalFrameSize.height / rect.height;

    return {
      x: Math.max(0, Math.round((event.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.round((event.clientY - rect.top) * scaleY)),
    };
  };

  const loginModeLabel =
    loginMode === 'fresh'
      ? 'Fresh login'
      : loginMode === 'cached'
        ? 'Cached session'
        : 'Session active';
  const loginModeTone =
    loginMode === 'fresh'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  const cookieExpiryLabel = formatCookieExpiry(cookieExpiresAt);
  const isConnected = connectionPhase === 'connected';
  const connectionLabel = isConnected
    ? 'Realtime connected'
    : connectionPhase === 'reconnecting'
      ? 'Realtime reconnecting'
      : connectionPhase === 'connecting'
        ? 'Realtime connecting'
        : 'Realtime offline';
  const loading = !hasLoadedFrame;

  return (
    <Card className="relative flex h-[800px] w-full flex-col overflow-hidden border-border shadow-none">
      {loading ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-background/95 backdrop-blur">
          <div className="relative mb-6 h-16 w-16">
            <div className="absolute inset-0 rounded-full border-4 border-gold/30"></div>
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-gold border-t-transparent"></div>
          </div>
          <h3 className="mb-2 text-xl font-bold tracking-tight text-textPrimary">
            Opening Copart live view
          </h3>
          <p className="max-w-md text-center text-sm font-medium text-textSecondary">
            Rendering the real Copart browser session as a page-only live view while keeping
            DevTools available as a fallback.
          </p>
        </div>
      ) : null}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] ${loginModeTone}`}
            >
              {loginModeLabel}
            </span>
            <span className="bg-surface inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-textSecondary">
              {isConnected ? (
                <Wifi className="text-success h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-300" />
              )}
              {connectionLabel}
            </span>
            {latencyMs != null ? (
              <span className="bg-surface inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-medium text-textSecondary">
                Realtime RTT {latencyMs}ms
              </span>
            ) : null}
            {frameAgeMs != null ? (
              <span className="bg-surface inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-medium text-textSecondary">
                Frame age {frameAgeMs}ms
              </span>
            ) : null}
            {queuedActionCount > 0 ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                {queuedActionCount} queued
              </span>
            ) : null}
            {isSessionStale ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
                Session refresh recommended
              </span>
            ) : null}
          </div>
          <div className="mt-2 text-xs text-textSecondary">
            <p>
              {accountEmail || 'Authenticated Copart session'} • {cookieExpiryLabel}
            </p>
            <p>
              Showing the Copart page directly. Open DevTools only when you need debugging controls.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {viewerUrl ? (
            <Button
              variant="outline"
              onClick={() => window.open(viewerUrl, '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink className="mr-2 h-4 w-4" /> Open DevTools
            </Button>
          ) : null}
          {onReconnect ? (
            <Button variant="outline" onClick={onReconnect}>
              Reconnect realtime
            </Button>
          ) : null}
          {onRefreshSession ? (
            <Button variant="outline" onClick={onRefreshSession}>
              <RefreshCw className="mr-2 h-4 w-4" /> Refresh session
            </Button>
          ) : null}
        </div>
      </div>

      <div
        className="relative h-full w-full overflow-hidden bg-neutral-950"
        onClick={(event) => {
          const mapped = mapPointerEvent(event);
          if (!mapped) {
            return;
          }

          void sendInteraction({ type: 'click', ...mapped });
        }}
        onWheel={(event) => {
          event.preventDefault();

          if (wheelLockRef.current) {
            return;
          }

          wheelLockRef.current = true;
          window.setTimeout(() => {
            wheelLockRef.current = false;
          }, 150);

          void sendInteraction({ type: 'scroll', deltaY: Math.round(event.deltaY) });
        }}
      >
        <img
          ref={imageRef}
          alt="Live Copart view"
          src={viewerFramePath}
          className="h-full w-full object-contain"
          onLoad={(event) => {
            setHasLoadedFrame(true);
            setNaturalFrameSize({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            });
          }}
          draggable={false}
        />
      </div>
    </Card>
  );
}
