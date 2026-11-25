import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { NETWORK_INTERCEPTOR_SCRIPT } from '../../lib/injections/networkInterceptor';
import { COPART_ADAPTER_SCRIPT } from '../../lib/injections/copartAdapter';
import { useWebViewMessage, WebViewMessageType } from '../../hooks/useWebViewMessage';

export interface ProxyAuctionJoinTarget {
  yardNumber?: string;
  lane?: string;
}

export interface ProxyAuctionWebViewRef {
  triggerJoin: (target?: ProxyAuctionJoinTarget) => void;
  injectJavaScript: (script: string) => void;
}

export interface ProxyAuctionWebViewProps {
  url: string;
  cookies?: {
    name: string;
    value: string;
    domain?: string;
    path?: string;
    secure?: boolean;
  }[];
  extraInjectedScript?: string;
  onJoinAuction?: (auctionId: string, lane: string, continueJoin: () => void) => void;
  onNetworkRequest?: (
    requestId: string,
    url: string,
    method: string,
  ) => Promise<
    | 'allow'
    | 'block'
    | { action: 'replace'; status: number; body: string }
    | { action: 'filter'; transform: string }
  >;
  onWebSocketMessage?: (url: string, data: string) => void;
  onError?: (error: string) => void;
  onProxySessionExpired?: () => boolean | void;
  blockedWsEvents?: string[];
  messageHandlers?: Partial<Record<WebViewMessageType, (payload: any) => void>>;
}

const MOBILE_SAFARI_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const PROXY_SESSION_EXPIRED_MESSAGE =
  'The secure Copart session expired. Refresh the auction session and try again.';

const logCopartProxyDebug = (label: string, details: Record<string, unknown>) => {
  if (!__DEV__) {
    return;
  }

  console.log(`[CopartProxyWebView] ${label}`, details);
};

const buildCookieInjectionScript = (cookies: ProxyAuctionWebViewProps['cookies'] = []): string =>
  cookies
    .map((cookie) => {
      const serializedCookie = `${cookie.name}=${cookie.value}; domain=${cookie.domain || '.copart.com'}; path=${cookie.path || '/'}; ${cookie.secure ? 'secure;' : ''}`;
      return `document.cookie = ${JSON.stringify(serializedCookie)};`;
    })
    .join('\n');

const buildCookieHeader = (cookies: ProxyAuctionWebViewProps['cookies'] = []) =>
  cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .filter(Boolean)
    .join('; ');

const buildContinueJoinScript = () => `
  (function() {
    if (typeof window.__JXB_TRIGGER_JOIN__ === 'function') {
      window.__JXB_TRIGGER_JOIN__();
    }
    true;
  })();
`;

const buildResolveNetworkRequestScript = (
  requestId: string,
  action: 'allow' | 'block' | 'replace' | 'filter',
  payload?: Record<string, unknown> | null,
) => `
  (function() {
    if (typeof window.__BM_RESOLVE_REQUEST__ === 'function') {
      window.__BM_RESOLVE_REQUEST__(
        ${JSON.stringify(requestId)},
        ${JSON.stringify(action)},
        ${JSON.stringify(payload ?? null)}
      );
    }
    true;
  })();
`;

const buildBlockedWsEventsScript = (blockedWsEvents: string[]) => `
  (function() {
    window.__BM_BLOCKED_WS_EVENTS__ = ${JSON.stringify(blockedWsEvents)};
    true;
  })();
`;

const buildTriggerJoinScript = (target?: ProxyAuctionJoinTarget) => {
  const normalizedTarget = {
    yardNumber: target?.yardNumber?.trim() || '',
    lane: target?.lane?.trim() || '',
  };

  return `
    (function() {
      var target = {
        yardNumber: ${JSON.stringify(normalizedTarget.yardNumber)},
        lane: ${JSON.stringify(normalizedTarget.lane)},
        enabled: ${JSON.stringify(Boolean(normalizedTarget.yardNumber || normalizedTarget.lane))}
      };

      window.__JXB_AUTO_JOIN_TARGET__ = target;

      if (typeof window.__JXB_ATTEMPT_AUTO_JOIN__ === 'function') {
        window.__JXB_ATTEMPT_AUTO_JOIN__();
        return true;
      }

      if (typeof window.__JXB_TRIGGER_JOIN__ === 'function') {
        window.__JXB_TRIGGER_JOIN__();
        return true;
      }

      return false;
    })();
    true;
  `;
};

const buildCopartPageDebugScript = () => `
  (function() {
    if (!window.ReactNativeWebView || !window.ReactNativeWebView.postMessage) {
      return true;
    }

    try {
      var laneRows = Array.prototype.slice.call(
        document.querySelectorAll('.list-view__row, .auction-lane-container, .widget-container, .lane-widget')
      ).slice(0, 5).map(function(container) {
        var text = String(container.textContent || '').replace(/\s+/g, ' ').trim();
        var laneNode =
          container.querySelector('[data-bind*="Lane" i]') ||
          container.querySelector('[data-uname*="lane" i]') ||
          container.querySelector('[class*="lane" i]') ||
          container.querySelector('.lane-name');
        var branchNode =
          container.querySelector('.event__name') ||
          container.querySelector('[data-uname*="branch" i]') ||
          container.querySelector('[class*="branch" i]') ||
          container.querySelector('[class*="yard" i]') ||
          container.querySelector('.location') ||
          container.querySelector('.branch-name');
        var joinNode =
          container.querySelector('.js-add-item') ||
          container.querySelector('button[data-uname*="join" i]') ||
          container.querySelector('button[class*="join" i]') ||
          container.querySelector('[role="button"][data-uname*="join" i]') ||
          container.querySelector('a[href*="join" i]');

        return {
          auctionId: (container.getAttribute('data-auction-id') || container.getAttribute('data-sale-id') || '').trim(),
          lane: String((laneNode && (laneNode.textContent || laneNode.innerText)) || '').replace(/\s+/g, ' ').trim(),
          branchName: String((branchNode && (branchNode.textContent || branchNode.innerText)) || '').replace(/\s+/g, ' ').trim(),
          hasJoinButton: !!joinNode,
          textSample: text.slice(0, 180)
        };
      });

      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'COPART_PAGE_DEBUG',
        payload: {
          href: window.location.href,
          title: document.title,
          readyState: document.readyState,
          bodyTextLength: document.body ? String(document.body.innerText || document.body.textContent || '').trim().length : 0,
          bodyHtmlLength: document.body ? String(document.body.innerHTML || '').length : 0,
          scriptCount: document.scripts ? document.scripts.length : 0,
          stylesheetCount: document.styleSheets ? document.styleSheets.length : 0,
          iframeCount: document.querySelectorAll('iframe').length,
          rootSample: String(
            (document.querySelector('#root, #app, app-root, main, body') || document.documentElement).textContent || ''
          ).replace(/\s+/g, ' ').trim().slice(0, 240),
          joinButtonCount: document.querySelectorAll('.js-add-item, button[data-uname*="join" i], button[class*="join" i], [role="button"][data-uname*="join" i], a[href*="join" i]').length,
          visibleLaneRows: laneRows
        }
      }));
    } catch (error) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'COPART_PAGE_DEBUG',
        payload: {
          href: window.location.href,
          title: document.title,
          readyState: document.readyState,
          error: error instanceof Error ? error.message : String(error)
        }
      }));
    }

    return true;
  })();
`;

const isProxyUrl = (candidate: string) =>
  candidate.includes('/api/auction-accounts/copart-live/proxy/');

const extractProxyBase = (
  proxyUrl: string,
): { baseUrl: string; upstreamReferer: string | null } | null => {
  try {
    const parsed = new URL(proxyUrl);
    if (!parsed.pathname.includes('/api/auction-accounts/copart-live/proxy/')) {
      return null;
    }

    return {
      baseUrl: `${parsed.origin}${parsed.pathname}`,
      upstreamReferer: parsed.searchParams.get('upstreamReferer'),
    };
  } catch {
    return null;
  }
};

const isDirectCopartNavigationUrl = (candidate: string) => {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    return host === 'copart.com' || host === 'www.copart.com' || host.endsWith('.copart.com');
  } catch {
    return false;
  }
};

const isExpiredProxySessionHttpError = ({
  statusCode,
  url,
  description,
}: {
  statusCode?: number;
  url?: string;
  description?: string;
}) => {
  if (statusCode !== 410) {
    return false;
  }

  return (
    url?.includes('/api/auction-accounts/copart-live/proxy/') ||
    /copart live proxy session expired/i.test(description ?? '')
  );
};

export const ProxyAuctionWebView = forwardRef<ProxyAuctionWebViewRef, ProxyAuctionWebViewProps>(
  function ProxyAuctionWebView(
    {
      url,
      cookies = [],
      extraInjectedScript = '',
      onJoinAuction,
      onNetworkRequest,
      onWebSocketMessage,
      onError,
      onProxySessionExpired,
      blockedWsEvents = ['LeaveAuctionEvent', 'LeaveVCBEvent'],
      messageHandlers,
    },
    ref,
  ) {
    const webviewRef = useRef<WebView>(null);

    const injectJavaScript = useCallback((script: string) => {
      webviewRef.current?.injectJavaScript(script);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        triggerJoin: (target) => {
          injectJavaScript(buildTriggerJoinScript(target));
        },
        injectJavaScript,
      }),
      [injectJavaScript],
    );

    const isProxiedSession = useMemo(() => isProxyUrl(url), [url]);
    const proxyBase = useMemo(() => extractProxyBase(url), [url]);

    const cookieInjectionScript = useMemo(
      () => (isProxiedSession ? '' : buildCookieInjectionScript(cookies)),
      [cookies, isProxiedSession],
    );
    const cookieHeader = useMemo(
      () => (isProxiedSession ? '' : buildCookieHeader(cookies)),
      [cookies, isProxiedSession],
    );
    const blockedWsEventsScript = useMemo(
      () => buildBlockedWsEventsScript(blockedWsEvents),
      [blockedWsEvents],
    );
    const httpInterceptFlagScript = useMemo(
      () => `window.__BM_INTERCEPT_HTTP__ = ${Boolean(onNetworkRequest)};`,
      [onNetworkRequest],
    );

    const combinedInjectionScript = useMemo(
      () => `
      ${cookieInjectionScript}
      ${blockedWsEventsScript}
      ${httpInterceptFlagScript}
      ${NETWORK_INTERCEPTOR_SCRIPT}
      ${COPART_ADAPTER_SCRIPT}
      ${extraInjectedScript}
    `,
      [blockedWsEventsScript, cookieInjectionScript, extraInjectedScript, httpInterceptFlagScript],
    );

    const redirectDirectCopartUrlThroughProxy = useCallback(
      (rawUrl: string) => {
        if (!proxyBase || !isDirectCopartNavigationUrl(rawUrl)) {
          return false;
        }

        const nextUrl = new URL(proxyBase.baseUrl);
        nextUrl.searchParams.set('url', rawUrl.replace(/^http:\/\//i, 'https://'));
        if (proxyBase.upstreamReferer) {
          nextUrl.searchParams.set('upstreamReferer', proxyBase.upstreamReferer);
        }

        logCopartProxyDebug('proxy:redirect-escaped-navigation', {
          escapedUrl: rawUrl,
          rewrittenUrl: nextUrl.toString(),
        });

        injectJavaScript(`window.location.assign(${JSON.stringify(nextUrl.toString())}); true;`);
        return true;
      },
      [injectJavaScript, proxyBase],
    );

    useEffect(() => {
      injectJavaScript(buildBlockedWsEventsScript(blockedWsEvents));
    }, [blockedWsEvents, injectJavaScript]);

    const builtInHandlers = useMemo<Partial<Record<WebViewMessageType, (payload: any) => void>>>(
      () => ({
        JOIN_AUCTION_CLICK: (payload) => {
          const continueJoin = () => {
            injectJavaScript(buildContinueJoinScript());
          };

          if (onJoinAuction) {
            onJoinAuction(
              payload?.auctionId ?? 'UNKNOWN_AUCTION',
              payload?.lane ?? 'UNKNOWN_LANE',
              continueJoin,
            );
            return;
          }

          continueJoin();
        },
        NETWORK_REQUEST_PENDING: (payload) => {
          const requestId = typeof payload?.requestId === 'string' ? payload.requestId : '';

          if (!requestId) {
            return;
          }

          void Promise.resolve(
            onNetworkRequest
              ? onNetworkRequest(
                  requestId,
                  typeof payload?.url === 'string' ? payload.url : '',
                  typeof payload?.method === 'string' ? payload.method : 'GET',
                )
              : 'allow',
          )
            .then((decision) => {
              if (decision === 'allow' || decision === 'block') {
                injectJavaScript(buildResolveNetworkRequestScript(requestId, decision));
                return;
              }

              if (decision && typeof decision === 'object' && decision.action === 'replace') {
                injectJavaScript(
                  buildResolveNetworkRequestScript(requestId, 'replace', {
                    status: decision.status,
                    body: decision.body,
                  }),
                );
                return;
              }

              if (decision && typeof decision === 'object' && decision.action === 'filter') {
                injectJavaScript(
                  buildResolveNetworkRequestScript(requestId, 'filter', {
                    transform: decision.transform,
                  }),
                );
                return;
              }

              injectJavaScript(buildResolveNetworkRequestScript(requestId, 'allow'));
            })
            .catch((error) => {
              if (onError) {
                onError(
                  error instanceof Error
                    ? error.message
                    : 'Failed to evaluate intercepted request.',
                );
              }

              injectJavaScript(buildResolveNetworkRequestScript(requestId, 'allow'));
            });
        },
        WEBSOCKET_RECEIVE: (payload) => {
          if (onWebSocketMessage) {
            onWebSocketMessage(payload.url, payload.data);
          }
        },
        COPART_PAGE_DEBUG: (payload) => {
          logCopartProxyDebug('page:debug', payload || {});
        },
        error_detected: () => {
          if (onError) {
            onError('An error or block was detected within the WebView session.');
          }
        },
      }),
      [injectJavaScript, onError, onJoinAuction, onNetworkRequest, onWebSocketMessage],
    );

    const mergedHandlers = useMemo<
      Partial<Record<WebViewMessageType, (payload: any) => void>>
    >(() => {
      if (!messageHandlers) {
        return builtInHandlers;
      }

      const handlers: Partial<Record<WebViewMessageType, (payload: any) => void>> = {
        ...messageHandlers,
      };

      (Object.entries(builtInHandlers) as [WebViewMessageType, (payload: any) => void][]).forEach(
        ([type, builtInHandler]) => {
          const customHandler = messageHandlers[type];
          handlers[type] = (payload) => {
            builtInHandler(payload);
            customHandler?.(payload);
          };
        },
      );

      return handlers;
    }, [builtInHandlers, messageHandlers]);

    const { onMessage } = useWebViewMessage(mergedHandlers);

    const handleHttpError = useCallback(
      (event: { nativeEvent: { description?: string; statusCode?: number; url?: string } }) => {
        const { description, statusCode, url: failedUrl } = event.nativeEvent;

        logCopartProxyDebug('http:error', {
          sourceUrl: url,
          failedUrl,
          statusCode,
          description,
        });

        if (
          isExpiredProxySessionHttpError({
            statusCode,
            url: failedUrl,
            description,
          })
        ) {
          const recovered = onProxySessionExpired?.() === true;

          if (recovered) {
            return;
          }

          onError?.(PROXY_SESSION_EXPIRED_MESSAGE);
          return;
        }

        if (onError) {
          onError(
            description || `HTTP ${statusCode ?? 'unknown'} while loading secure auction view.`,
          );
        }
      },
      [onError, onProxySessionExpired, url],
    );

    return (
      <View style={styles.container}>
        <WebView
          ref={webviewRef}
          source={{
            uri: url,
            ...(cookieHeader ? { headers: { Cookie: cookieHeader } } : {}),
          }}
          originWhitelist={['*']}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          javaScriptEnabled={true}
          javaScriptCanOpenWindowsAutomatically={true}
          domStorageEnabled={true}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          mixedContentMode="compatibility"
          allowsBackForwardNavigationGestures={false}
          setSupportMultipleWindows={false}
          userAgent={MOBILE_SAFARI_USER_AGENT}
          scalesPageToFit={false}
          injectedJavaScriptBeforeContentLoaded={combinedInjectionScript}
          onShouldStartLoadWithRequest={(request) => {
            if (request.url && redirectDirectCopartUrlThroughProxy(request.url)) {
              return false;
            }
            return true;
          }}
          onOpenWindow={(syntheticEvent) => {
            const targetUrl = syntheticEvent.nativeEvent?.targetUrl;
            if (!targetUrl) {
              return;
            }

            if (redirectDirectCopartUrlThroughProxy(targetUrl)) {
              return;
            }

            injectJavaScript(`window.location.assign(${JSON.stringify(targetUrl)}); true;`);
          }}
          onMessage={onMessage}
          onHttpError={handleHttpError}
          onLoadStart={(event) => {
            logCopartProxyDebug('load:start', {
              sourceUrl: url,
              currentUrl: event.nativeEvent.url,
            });
          }}
          onLoadEnd={(event) => {
            logCopartProxyDebug('load:end', {
              sourceUrl: url,
              currentUrl: event.nativeEvent.url,
            });

            if (__DEV__) {
              injectJavaScript(buildCopartPageDebugScript());
            }
          }}
          onNavigationStateChange={(navState) => {
            logCopartProxyDebug('nav:change', {
              sourceUrl: url,
              currentUrl: navState.url,
              title: navState.title,
              loading: navState.loading,
              canGoBack: navState.canGoBack,
              canGoForward: navState.canGoForward,
            });
          }}
          startInLoadingState={true}
          renderLoading={() => (
            <View style={styles.loader}>
              <ActivityIndicator size="large" color="#0066cc" />
            </View>
          )}
          onError={(syntheticEvent) => {
            logCopartProxyDebug('load:error', {
              sourceUrl: url,
              currentUrl: syntheticEvent.nativeEvent.url,
              description: syntheticEvent.nativeEvent.description,
            });

            if (onError) {
              onError(syntheticEvent.nativeEvent.description);
            }
          }}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  loader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
  },
});
