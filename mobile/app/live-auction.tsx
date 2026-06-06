import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { ProxyAuctionWebView } from '../components/auction/ProxyAuctionWebView';
import { useCopartWebSocket } from '../hooks/useCopartWebSocket';
import { getAutoLoginScript } from '../lib/injections/autoLoginScript';

export default function LiveAuctionScreen() {
  // Extract parameters passed from the previous screen navigating to here
  const { username, password, url, isBiddingActive, yardNumber, laneName } = useLocalSearchParams<{
    username?: string;
    password?: string;
    url?: string;
    isBiddingActive?: string;
    yardNumber?: string;
    laneName?: string;
  }>();

  // Realtime hook that holds our local parsed state of the G2 Auction
  const { handleWebSocketReceive } = useCopartWebSocket();

  // Create the combined script that will instantly authenticate as it boots
  const autoLoginInjection = useMemo(() => {
    if (username && password) {
      return getAutoLoginScript(username, password, url);
    }
    return '';
  }, [password, url, username]);

  const autoJoinInjection = useMemo(() => {
    if (isBiddingActive !== '1') {
      return '';
    }

    return `
      window.__JXB_AUTO_JOIN_TARGET__ = {
        yardNumber: ${JSON.stringify(yardNumber || '')},
        lane: ${JSON.stringify(laneName || '')},
        enabled: true
      };
      if (typeof window.__JXB_ATTEMPT_AUTO_JOIN__ === 'function') {
        window.__JXB_ATTEMPT_AUTO_JOIN__();
      }
    `;
  }, [isBiddingActive, laneName, yardNumber]);

  const combinedExtraInjection = useMemo(
    () => [autoLoginInjection, autoJoinInjection].filter(Boolean).join('\n'),
    [autoJoinInjection, autoLoginInjection],
  );

  const handleJoinAuction = (auctionId: string, lane: string, continueJoin: () => void) => {
    console.log('[User UI Click] Asking RN to join Auction', auctionId, 'on Lane', lane);
    // Here we would typically initialize an internal bid queue or register
    // in our backend that the user is now active in this lane.
    continueJoin();
  };

  return (
    <View style={styles.container}>
      {/* 2. The Proxied Web Environment */}
      <ProxyAuctionWebView
        // Start on the intended target; Copart will redirect to login when needed and the injected script will bring the session back here.
        url={url || 'https://www.copart.com/login'}
        extraInjectedScript={combinedExtraInjection}
        onWebSocketMessage={handleWebSocketReceive}
        onJoinAuction={handleJoinAuction}
        onError={(err) => console.error('WebView Proxy Error:', err)}
      />
    </View>
  );
}

const styles = StyleSheet.create<any>({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  /* ui removed */
});
