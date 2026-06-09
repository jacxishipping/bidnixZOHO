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
  blockedWsEvents?: string[];
  messageHandlers?: Partial<Record<WebViewMessageType, (payload: any) => void>>;
}

const MOBILE_SAFARI_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';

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

    const cookieInjectionScript = useMemo(() => buildCookieInjectionScript(cookies), [cookies]);
    const cookieHeader = useMemo(() => buildCookieHeader(cookies), [cookies]);
    const blockedWsEventsScript = useMemo(
      () => buildBlockedWsEventsScript(blockedWsEvents),
      [blockedWsEvents],
    );

    const combinedInjectionScript = useMemo(
      () => `
      ${cookieInjectionScript}
      ${blockedWsEventsScript}
      ${NETWORK_INTERCEPTOR_SCRIPT}
      ${COPART_ADAPTER_SCRIPT}
      ${extraInjectedScript}
    `,
      [blockedWsEventsScript, cookieInjectionScript, extraInjectedScript],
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

    return (
      <View style={styles.container}>
        <WebView
          ref={webviewRef}
          source={{
            uri: url,
            headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
          }}
          sharedCookiesEnabled={true}
          thirdPartyCookiesEnabled={true}
          javaScriptEnabled={true}
          javaScriptCanOpenWindowsAutomatically={true}
          domStorageEnabled={true}
          setSupportMultipleWindows={false}
          userAgent={MOBILE_SAFARI_USER_AGENT}
          scalesPageToFit={false}
          injectedJavaScriptBeforeContentLoaded={combinedInjectionScript}
          onMessage={onMessage}
          startInLoadingState={true}
          renderLoading={() => (
            <View style={styles.loader}>
              <ActivityIndicator size="large" color="#0066cc" />
            </View>
          )}
          onError={(syntheticEvent) => {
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
