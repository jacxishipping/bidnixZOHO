import React, { useMemo } from 'react';
import { View, StyleSheet, Text, Platform } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { ProxyAuctionWebView } from '../components/auction/ProxyAuctionWebView';
import { useCopartWebSocket } from '../hooks/useCopartWebSocket';
import { getAutoLoginScript } from '../lib/injections/autoLoginScript';

export default function LiveAuctionScreen() {
  // Extract parameters passed from the previous screen navigating to here
  const { username, password, label, imageUrl, estimatedValue, titleCode, damage } =
    useLocalSearchParams<{
      username?: string;
      password?: string;
      label?: string;
      imageUrl?: string;
      estimatedValue?: string;
      titleCode?: string;
      damage?: string;
    }>();

  // Realtime hook that holds our local parsed state of the G2 Auction
  const { auctionState, handleWebSocketReceive } = useCopartWebSocket();

  // Create the combined script that will instantly authenticate as it boots
  const autoLoginInjection = useMemo(() => {
    if (username && password) {
      return getAutoLoginScript(username, password);
    }
    return '';
  }, [username, password]);

  const handleJoinAuction = (auctionId: string, lane: string) => {
    console.log('[User UI Click] Asking RN to join Auction', auctionId, 'on Lane', lane);
    // Here we would typically initialize an internal bid queue or register
    // in our backend that the user is now active in this lane.
  };

  return (
    <View style={styles.container}>
      {/* 2. The Proxied Web Environment */}
      <ProxyAuctionWebView
        // Start on Copart Login, our auto-login script immediately posts credentials and pushes the user into G2
        url="https://www.copart.com/login"
        extraInjectedScript={autoLoginInjection}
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
