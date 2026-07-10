'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Radio, RefreshCw, Wifi, WifiOff, Server } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

type JoinState = 'idle' | 'joining' | 'joined' | 'error';

type DesktopBridge = {
  openAuctionWindow?: (url: string, cookieHeader?: string) => Promise<{ opened?: boolean }>;
};

interface WebProxyAuctionProps {
  proxySessionId: string;
  targetUrl: string;
  upstreamReferer?: string | null;
  lotNumber: string;
  vehicleId?: string | null;
  yardNumber?: string | null;
  laneName?: string | null;
  accountEmail?: string | null;
  loginMode?: 'cached' | 'fresh';
  cookieExpiresAt?: string | null;
  connectionPhase?: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';
  latencyMs?: number | null;
  queuedActionCount?: number;
  isSessionStale?: boolean;
  onReconnect?: () => void;
  onRefreshSession?: () => void;
  onValidateJoin?: (targetUrl: string) => Promise<{ allowed: boolean; message: string }>;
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

const buildDesktopJoinAdapterScript = (yardNumber?: string | null, laneName?: string | null) => `
  (function() {
    if (window.__JXB_DESKTOP_JOIN_ADAPTER_ACTIVE__) return true;
    window.__JXB_DESKTOP_JOIN_ADAPTER_ACTIVE__ = true;

    function escapeXPathText(value) {
      if (value.indexOf("'") === -1) return "'" + value + "'";
      if (value.indexOf('"') === -1) return '"' + value + '"';
      return "concat('" + value.split("'").join("', \"'\", '") + "')";
    }

    function normalizeText(value) {
      return String(value || '').replace(/\\s+/g, ' ').trim();
    }

    function getText(selectors, root) {
      var host = root || document;
      for (var index = 0; index < selectors.length; index += 1) {
        var node = host.querySelector(selectors[index]);
        var text = normalizeText(node && (node.textContent || node.innerText || ''));
        if (text) return text;
      }
      return '';
    }

    function getLaneMetadata(container) {
      return {
        auctionId: normalizeText(container.getAttribute('data-auction-id') || container.getAttribute('data-sale-id') || ''),
        branchName: getText([
          '.event__name',
          '[data-uname*="branch" i]',
          '[class*="branch" i]',
          '[class*="yard" i]',
          '.location',
          '.branch-name'
        ], container),
        lane: normalizeText(container.getAttribute('data-lane') || getText([
          '[data-bind*="Lane" i]',
          '[data-uname*="lane" i]',
          '[class*="lane" i]',
          '.lane-name'
        ], container)) || 'UNKNOWN_LANE'
      };
    }

    function getAutoJoinTarget() {
      var target = window.__JXB_AUTO_JOIN_TARGET__ || {};
      return {
        enabled: !!target.enabled,
        yardNumber: normalizeText(target.yardNumber || ''),
        lane: normalizeText(target.lane || '')
      };
    }

    function findNativeJoinButton(container, metadata) {
      var localButton = container.querySelector('.js-add-item') ||
        container.querySelector('button[data-uname*="join" i]') ||
        container.querySelector('button[class*="join" i]') ||
        container.querySelector('[role="button"][data-uname*="join" i]') ||
        container.querySelector('a[href*="join" i]');

      if (localButton) return localButton;

      if (metadata && metadata.branchName && metadata.lane) {
        var xpath = "//div[contains(@class, 'list-view__row')]" +
          "[.//span[contains(@class, 'event__name') and normalize-space()=" + escapeXPathText(metadata.branchName) + "]]" +
          "[.//*[contains(@data-bind, 'Lane') or contains(@data-uname, 'lane') or contains(@class, 'lane')]" +
          "[normalize-space()=" + escapeXPathText(metadata.lane) + "]]";
        var match = document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;

        if (match) {
          return match.querySelector('.js-add-item') ||
            match.querySelector('button[data-uname*="join" i]') ||
            match.querySelector('button[class*="join" i]') ||
            match.querySelector('[role="button"][data-uname*="join" i]') ||
            match.querySelector('a[href*="join" i]');
        }
      }

      return null;
    }

    function containerMatchesTarget(container, target) {
      if (!target.enabled) return false;
      var metadata = getLaneMetadata(container);
      var haystack = normalizeText([
        metadata.branchName,
        metadata.lane,
        container.getAttribute('data-auction-id') || '',
        container.textContent || ''
      ].join(' ')).toLowerCase();

      if (target.lane && haystack.indexOf(target.lane.toLowerCase()) === -1) return false;
      if (target.yardNumber && haystack.indexOf(target.yardNumber.toLowerCase()) === -1) return false;
      return !!findNativeJoinButton(container);
    }

    function notifyHost(type, payload) {
      window.parent.postMessage({
        source: 'jxbidding-desktop-auction',
        type: type,
        payload: payload || {}
      }, window.location.origin);
    }

    function triggerNativeJoin(container) {
      if (!container) return false;
      var nativeTarget = findNativeJoinButton(container) || container.querySelector('a[href]') || container;
      ['pointerdown', 'mousedown', 'mouseup', 'click'].forEach(function(type) {
        nativeTarget.dispatchEvent(new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window
        }));
      });
      if (typeof nativeTarget.click === 'function') nativeTarget.click();
              return !!findNativeJoinButton(container, metadata);
    }

            function triggerNativeJoin(container, metadata) {
      var target = getAutoJoinTarget();
              var nativeTarget = findNativeJoinButton(container, metadata) || container.querySelector('a[href]') || container;
      var containers = Array.prototype.slice.call(
        document.querySelectorAll('.list-view__row, .auction-lane-container, .widget-container, .lane-widget')
      );
      var matchedContainer = containers.find(function(container) {
        return containerMatchesTarget(container, target);
      });
      if (!matchedContainer) return false;

      var metadata = getLaneMetadata(matchedContainer);
      window.__JXB_TRIGGER_JOIN__ = function() {
        var joined = triggerNativeJoin(matchedContainer, metadata);
        if (joined) {
          window.__JXB_AUTO_JOIN_DONE__ = true;
          notifyHost('AUTO_JOIN_DONE', {
            auctionId: metadata.auctionId || 'UNKNOWN_AUCTION',
            lane: metadata.lane || target.lane || 'UNKNOWN_LANE',
            branchName: metadata.branchName || target.yardNumber || ''
          });
        }
        return joined;
      };

      notifyHost('JOIN_AUCTION_CLICK', {
        auctionId: metadata.auctionId || 'UNKNOWN_AUCTION',
        lane: metadata.lane || target.lane || 'UNKNOWN_LANE',
        branchName: metadata.branchName || target.yardNumber || ''
      });
      return true;
    }

    function insertJoinButtons() {
      var containers = document.querySelectorAll('.list-view__row, .auction-lane-container, .widget-container, .lane-widget');
      Array.prototype.forEach.call(containers, function(container) {
        var metadata = getLaneMetadata(container);
        if (container.querySelector('.jxb-desktop-join-auction-btn') || !findNativeJoinButton(container, metadata)) return;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'jxb-desktop-join-auction-btn';
        button.textContent = 'Join Lane';
        button.addEventListener('click', function(event) {
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
          window.__JXB_TRIGGER_JOIN__ = function() {
            return triggerNativeJoin(container, getLaneMetadata(container));
          };
          notifyHost('JOIN_AUCTION_CLICK', {
            auctionId: metadata.auctionId || 'UNKNOWN_AUCTION',
            lane: metadata.lane || 'UNKNOWN_LANE',
            branchName: metadata.branchName || ''
          });
          return false;
        }, true);
        container.prepend(button);
      });
      attemptAutoJoin();
    }

    var style = document.createElement('style');
    style.textContent = [
      '.jxb-desktop-join-auction-btn {',
      '  appearance: none;',
      '  border: 0;',
      '  border-radius: 8px;',
      '  background: #d4a017;',
      '  color: #0f172a;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  font: 700 13px/1.1 system-ui, -apple-system, Segoe UI, sans-serif;',
      '  margin: 8px;',
      '  min-height: 36px;',
      '  padding: 0 14px;',
      '  position: relative;',
      '  z-index: 2147483647;',
      '}'
    ].join('\\n');
    document.head && document.head.appendChild(style);

    window.__JXB_AUTO_JOIN_TARGET__ = {
      yardNumber: ${JSON.stringify(yardNumber?.trim() ?? '')},
      lane: ${JSON.stringify(laneName?.trim() ?? '')},
      enabled: ${JSON.stringify(Boolean(yardNumber?.trim() || laneName?.trim()))}
    };
    window.__JXB_ATTEMPT_AUTO_JOIN__ = attemptAutoJoin;

    var observer = new MutationObserver(insertJoinButtons);
    function init() {
      if (!document.body) {
        window.requestAnimationFrame(init);
        return;
      }
      observer.observe(document.body, { childList: true, subtree: true });
      insertJoinButtons();
      notifyHost('COPART_ADAPTER_READY', {});
    }
    init();
    return true;
  })();
`;

const getDesktopBridge = () =>
  typeof window !== 'undefined'
    ? (window as Window & { jxbiddingDesktop?: DesktopBridge }).jxbiddingDesktop
    : undefined;

export function WebProxyAuctionFrame({
  proxySessionId,
  targetUrl,
  upstreamReferer,
  lotNumber,
  vehicleId,
  yardNumber,
  laneName,
  accountEmail,
  loginMode,
  cookieExpiresAt,
  connectionPhase = 'connected',
  latencyMs = null,
  queuedActionCount = 0,
  isSessionStale = false,
  onReconnect,
  onRefreshSession,
  onValidateJoin,
}: WebProxyAuctionProps) {
  const [loadedProxyUrl, setLoadedProxyUrl] = useState<string | null>(null);
  const [joinState, setJoinState] = useState<JoinState>('idle');
  const [joinMessage, setJoinMessage] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // NOTE on Web Security:
  // Unlike React Native's Webview, modern browsers enforce X-Frame-Options.
  // Copart will block being rendered in a standard <iframe>.
  // To make this work on a web frontend, this iframe must point to a
  // Reverse Proxy Server (e.g. an Nginx or Node proxy) that:
  // 1. Forwards the request to Copart
  // 2. Attaches the broker's cookies generated by our Puppeteer backend
  // 3. Strips the "X-Frame-Options: SAMEORIGIN" header from the response

  const proxyUrl = `/api/auction-accounts/copart-live/proxy/${encodeURIComponent(proxySessionId)}?url=${encodeURIComponent(targetUrl)}${upstreamReferer ? `&upstreamReferer=${encodeURIComponent(upstreamReferer)}` : ''}`;
  const loading = loadedProxyUrl !== proxyUrl;
  const hasJoinTarget = Boolean(yardNumber?.trim() || laneName?.trim());
  const desktopBridge = getDesktopBridge();

  useEffect(() => {
    // If running in the Electron Desktop App, instruct it to open a
    // native window bypassing the iframe proxy.
    if (desktopBridge?.openAuctionWindow && targetUrl) {
      desktopBridge.openAuctionWindow(targetUrl).catch((err) => {
        console.error('Failed to launch native electron window for auction', err);
      });
    }
  }, [targetUrl, desktopBridge]);

  const injectIntoFrame = useCallback((script: string) => {
    try {
      const targetWindow = iframeRef.current?.contentWindow as
        | (Window & { eval: (script: string) => unknown })
        | null
        | undefined;
      targetWindow?.eval(script);
      return true;
    } catch {
      return false;
    }
  }, []);

  const injectJoinAdapter = useCallback(() => {
    const injected = injectIntoFrame(buildDesktopJoinAdapterScript(yardNumber, laneName));
    if (!injected) {
      setJoinState('error');
      setJoinMessage('Unable to prepare the desktop join bridge inside the secure Copart frame.');
    }
  }, [injectIntoFrame, laneName, yardNumber]);

  const openDesktopAuctionWindow = useCallback(async () => {
    const desktopBridge = getDesktopBridge();

    if (!desktopBridge?.openAuctionWindow) {
      return false;
    }

    const result = await desktopBridge.openAuctionWindow(proxyUrl);

    if (!result?.opened) {
      throw new Error('Unable to open the Copart lane in a new desktop window.');
    }

    setJoinState('joined');
    setJoinMessage('Opened the Copart lane in a new desktop window.');
    return true;
  }, [proxyUrl]);

  const triggerJoin = useCallback(() => {
    if (!hasJoinTarget || joinState === 'joining') {
      return;
    }

    setJoinState('joining');
    setJoinMessage(null);

    const desktopBridge = getDesktopBridge();

    if (desktopBridge?.openAuctionWindow) {
      setJoinMessage(
        `Validating ${yardNumber || 'selected yard'} ${laneName || 'lane'} before opening.`,
      );

      const validate = onValidateJoin
        ? onValidateJoin(targetUrl)
        : Promise.resolve({ allowed: true, message: 'Join allowed.' });

      void validate
        .then(async (result) => {
          if (!result.allowed) {
            setJoinState('error');
            setJoinMessage(result.message);
            return;
          }

          await openDesktopAuctionWindow();
        })
        .catch((error) => {
          setJoinState('error');
          setJoinMessage(
            error instanceof Error ? error.message : 'Unable to open this Copart lane.',
          );
        });
      return;
    }

    const triggered = injectIntoFrame(`
      (function() {
        window.__JXB_AUTO_JOIN_TARGET__ = {
          yardNumber: ${JSON.stringify(yardNumber?.trim() ?? '')},
          lane: ${JSON.stringify(laneName?.trim() ?? '')},
          enabled: ${JSON.stringify(hasJoinTarget)}
        };
        if (typeof window.__JXB_ATTEMPT_AUTO_JOIN__ === 'function') {
          return window.__JXB_ATTEMPT_AUTO_JOIN__();
        }
        if (typeof window.__JXB_TRIGGER_JOIN__ === 'function') {
          return window.__JXB_TRIGGER_JOIN__();
        }
        return false;
      })();
    `);

    if (!triggered) {
      setJoinState('error');
      setJoinMessage('The secure Copart frame is not ready to join this lane yet.');
    }
  }, [
    hasJoinTarget,
    injectIntoFrame,
    joinState,
    laneName,
    onValidateJoin,
    openDesktopAuctionWindow,
    targetUrl,
    yardNumber,
  ]);

  const continueJoin = useCallback(() => {
    if (getDesktopBridge()?.openAuctionWindow) {
      void openDesktopAuctionWindow().catch((error) => {
        setJoinState('error');
        setJoinMessage(
          error instanceof Error
            ? error.message
            : 'Unable to open the Copart lane in a new desktop window.',
        );
      });
      return;
    }

    const continued = injectIntoFrame(`
      (function() {
        if (typeof window.__JXB_TRIGGER_JOIN__ === 'function') {
          return window.__JXB_TRIGGER_JOIN__();
        }
        return false;
      })();
    `);

    if (!continued) {
      setJoinState('error');
      setJoinMessage(
        'The Copart join button is no longer available. Refresh the session and try again.',
      );
    }
  }, [injectIntoFrame, openDesktopAuctionWindow]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) {
        return;
      }

      const data = event.data as
        | { source?: string; type?: string; payload?: { lane?: string; branchName?: string } }
        | undefined;

      if (data?.source !== 'jxbidding-desktop-auction') {
        return;
      }

      if (data.type === 'COPART_ADAPTER_READY') {
        if (hasJoinTarget) {
          window.setTimeout(triggerJoin, 300);
        }
        return;
      }

      if (data.type === 'AUTO_JOIN_DONE') {
        setJoinState('joined');
        setJoinMessage('Joined the Copart lane.');
        return;
      }

      if (data.type !== 'JOIN_AUCTION_CLICK') {
        return;
      }

      setJoinState('joining');
      setJoinMessage(
        `Validating ${data.payload?.branchName || yardNumber || 'selected yard'} ${data.payload?.lane || laneName || 'lane'} before joining.`,
      );

      const validate = onValidateJoin
        ? onValidateJoin(targetUrl)
        : Promise.resolve({ allowed: true, message: 'Join allowed.' });

      void validate
        .then((result) => {
          if (!result.allowed) {
            setJoinState('error');
            setJoinMessage(result.message);
            return;
          }

          continueJoin();
        })
        .catch((error) => {
          setJoinState('error');
          setJoinMessage(
            error instanceof Error ? error.message : 'Unable to validate this Copart join request.',
          );
        });
    };

    window.addEventListener('message', handleMessage);

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [continueJoin, hasJoinTarget, laneName, onValidateJoin, targetUrl, triggerJoin, yardNumber]);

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

  return (
    <Card className="relative flex h-[800px] w-full flex-col overflow-hidden border-border shadow-none">
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-background/95 backdrop-blur">
          <div className="relative mb-6 h-16 w-16">
            <div className="absolute inset-0 rounded-full border-4 border-gold/30"></div>
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-gold border-t-transparent"></div>
          </div>
          <h3 className="mb-2 text-xl font-bold tracking-tight text-textPrimary">
            Securing live proxy connection
          </h3>
          <p className="flex items-center gap-2 text-sm font-medium text-textSecondary">
            <span className="bg-success h-2 w-2 animate-pulse rounded-full"></span>
            Negotiating secure WebSockets
          </p>
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-textSecondary">
            Active session
          </p>
          <p className="truncate text-sm font-medium text-textPrimary">
            {accountEmail ?? 'Copart account selected'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-textSecondary">
            Lot {lotNumber}
          </span>
          {vehicleId ? (
            <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-textSecondary">
              Vehicle linked
            </span>
          ) : null}
          <span
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${loginModeTone}`}
          >
            {loginModeLabel}
          </span>
          <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-textSecondary">
            {cookieExpiryLabel}
          </span>
          {isSessionStale ? (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
              Session needs attention
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between border-b border-border bg-[#121212] px-4 py-2 font-mono text-xs text-textSecondary">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5">
            {isConnected ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-300" />
            )}
            {connectionLabel}
          </span>
          {latencyMs != null ? <span>{latencyMs}ms</span> : null}
          {queuedActionCount > 0 ? <span>{queuedActionCount} queued</span> : null}
          {isSessionStale ? (
            <span className="flex items-center gap-1.5 text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Session stale
            </span>
          ) : null}
          <span className="opacity-40">|</span>
          <span className="max-w-[200px] truncate text-gold">{targetUrl}</span>
        </div>
        <div className="flex items-center gap-2">
          {hasJoinTarget ? (
            <Button
              type="button"
              size="sm"
              onClick={triggerJoin}
              disabled={joinState === 'joining'}
              className="gap-1.5"
            >
              {joinState === 'joined' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Radio className="h-3.5 w-3.5" />
              )}
              {joinState === 'joining'
                ? 'Joining...'
                : joinState === 'joined'
                  ? 'Joined'
                  : `Join ${yardNumber && laneName ? `${yardNumber} / ${laneName}` : yardNumber || laneName}`}
            </Button>
          ) : null}
          {onReconnect ? (
            <Button type="button" variant="outline" size="sm" onClick={onReconnect}>
              Reconnect
            </Button>
          ) : null}
          {onRefreshSession ? (
            <Button type="button" size="sm" onClick={onRefreshSession} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh session
            </Button>
          ) : null}
        </div>
      </div>

      {joinMessage ? (
        <div className="border-b border-border bg-card px-4 py-2 text-xs font-medium text-textSecondary">
          <span
            className={
              joinState === 'error' ? 'text-red-500' : joinState === 'joined' ? 'text-success' : ''
            }
          >
            {joinMessage}
          </span>
        </div>
      ) : null}

      {desktopBridge ? (
        <div className="m-4 flex flex-1 flex-col items-center justify-center space-y-4 rounded-lg border border-slate-800 bg-slate-900 p-8 shadow-xl">
          <Server className="shadow-cyan h-10 w-10 animate-pulse text-cyan-500" />
          <h3 className="text-xl font-medium tracking-tight text-slate-200">
            Active Native Window Mode
          </h3>
          <p className="max-w-sm text-center text-sm leading-relaxed text-slate-400">
            The Copart Live Auction has been securely launched in a separate native Chromium window
            to completely negate hCaptcha iframe detection. Do not close this panel, it maintains
            background sync.
          </p>
        </div>
      ) : (
        <div className="relative flex flex-1 items-start justify-center overflow-hidden bg-black pb-6 pt-4 sm:pt-6">
          <div className="relative mx-auto h-full w-full max-w-[420px] overflow-hidden rounded-xl bg-card shadow-2xl ring-1 ring-border transition-all duration-300">
            <iframe
              ref={iframeRef}
              src={proxyUrl}
              className="absolute inset-0 h-full w-full border-0"
              onLoad={() => {
                setLoadedProxyUrl(proxyUrl);
                setJoinState('idle');
                setJoinMessage(null);
                window.setTimeout(injectJoinAdapter, 150);
              }}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
              title="Live Auction Proxy"
            />
          </div>
        </div>
      )}
    </Card>
  );
}
