import React, { useRef } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { NETWORK_INTERCEPTOR_SCRIPT } from '../../lib/injections/networkInterceptor';
import { COPART_ADAPTER_SCRIPT } from '../../lib/injections/copartAdapter';
import { useWebViewMessage } from '../../hooks/useWebViewMessage';

export interface ProxyAuctionWebViewProps {
  url: string;
  cookies?: {
    name: string;
    value: string;
    domain: string;
    path: string;
    secure: boolean;
  }[];
  extraInjectedScript?: string;
  onJoinAuction?: (auctionId: string, lane: string, continueJoin: () => void) => void;
  onWebSocketMessage?: (url: string, data: string) => void;
  onError?: (error: string) => void;
}

export function ProxyAuctionWebView({
  url,
  cookies = [],
  extraInjectedScript = '',
  onJoinAuction,
  onWebSocketMessage,
  onError,
}: ProxyAuctionWebViewProps) {
  const webviewRef = useRef<WebView>(null);

  // 1. Prepare Cookie String
  const cookieInjectionScript = cookies
    .map(
      (c) =>
        `document.cookie = "${c.name}=${c.value}; domain=${c.domain || '.copart.com'}; path=${c.path || '/'}; ${c.secure ? 'secure;' : ''}";`,
    )
    .join('\\n');

  // 2. Combine the injected scripts
  // We run the NETWORK_INTERCEPTOR_SCRIPT first so it catches everything
  // Then the COPART_ADAPTER_SCRIPT to modify the UI.
  const combinedInjectionScript = `
    ${cookieInjectionScript}
    ${NETWORK_INTERCEPTOR_SCRIPT}
    ${COPART_ADAPTER_SCRIPT}
    ${extraInjectedScript}
  `;

  // 3. Setup Message Bridge
  const { onMessage } = useWebViewMessage({
    JOIN_AUCTION_CLICK: (payload) => {
      const continueJoin = () => {
        webviewRef.current?.injectJavaScript(`
          (function() {
            if (typeof window.__JXB_TRIGGER_JOIN__ === 'function') {
              window.__JXB_TRIGGER_JOIN__();
            }
            true;
          })();
        `);
      };

      if (onJoinAuction) {
        onJoinAuction(payload.auctionId, payload.lane, continueJoin);
        return;
      }

      continueJoin();
    },
    WEBSOCKET_RECEIVE: (payload) => {
      // Decode or process WebSocket data
      if (onWebSocketMessage) {
        onWebSocketMessage(payload.url, payload.data);
      }
    },
    error_detected: () => {
      if (onError) onError('An error or block was detected within the WebView session.');
    },
  });

  return (
    <View style={styles.container}>
      <WebView
        ref={webviewRef}
        source={{ uri: url }}
        sharedCookiesEnabled={true}
        thirdPartyCookiesEnabled={true}
        javaScriptEnabled={true}
        javaScriptCanOpenWindowsAutomatically={true}
        domStorageEnabled={true}
        setSupportMultipleWindows={false}
        // Essential to bypass Copart's mobile restrictions
        userAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1"
        scalesPageToFit={false}
        // Inject before React/DOM loads
        injectedJavaScriptBeforeContentLoaded={combinedInjectionScript}
        onMessage={onMessage}
        startInLoadingState={true}
        renderLoading={() => (
          <View style={styles.loader}>
            <ActivityIndicator size="large" color="#0066cc" />
          </View>
        )}
        onError={(syntheticEvent) => {
          if (onError) onError(syntheticEvent.nativeEvent.description);
        }}
      />
    </View>
  );
}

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
