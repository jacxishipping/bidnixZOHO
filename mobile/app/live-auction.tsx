import React, { useMemo } from 'react';
import { View, StyleSheet, Text, Platform, Image } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { ProxyAuctionWebView } from '../components/auction/ProxyAuctionWebView';
import { useCopartWebSocket } from '../hooks/useCopartWebSocket';
import { getAutoLoginScript } from '../lib/injections/autoLoginScript';

export default function LiveAuctionScreen() {
  // Extract parameters passed from the previous screen navigating to here
  const { 
    username, password,
    label, imageUrl, estimatedValue, titleCode, damage 
  } = useLocalSearchParams<{ 
    username?: string; password?: string;
    label?: string; imageUrl?: string; estimatedValue?: string;
    titleCode?: string; damage?: string;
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
    console.log(\`[User UI Click] Asking RN to join Auction \${auctionId} on Lane \${lane}\`);
    // Here we would typically initialize an internal bid queue or register
    // in our backend that the user is now active in this lane.
  };

  return (
    <View style={styles.container}>
      {/* 1. Our Custom Bidding Overlay (React Native Layer) */}
      {/* This renders OVER the Copart WebView for pure native responsiveness */}
      <View style={styles.statusBar}>
        {label ? (
          <View style={styles.vehicleInfoRow}>
            {imageUrl ? (
              <Image source={{ uri: imageUrl }} style={styles.vehicleImage} />
            ) : (
              <View style={styles.vehicleImagePlaceholder} />
            )}
            <View style={styles.vehicleDetails}>
              <Text style={styles.vehicleTitle} numberOfLines={1}>{label}</Text>
              <Text style={styles.vehicleSubTitle} numberOfLines={1}>
                {titleCode ? `${titleCode} • ` : ''}{damage || 'Unknown Damage'}
              </Text>
              <Text style={styles.vehicleEstimated}>
                Est: {estimatedValue ? `$${estimatedValue}` : '--'}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.statusGrid}>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Current Lot:</Text>
            <Text style={styles.statusValue}>{auctionState.currentLot || 'Waiting...'}</Text>
          </View>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Bid:</Text>
            <Text style={styles.statusValue}>
              {auctionState.currentBid ? `$${auctionState.currentBid.toLocaleString()}` : '--'}
            </Text>
          </View>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>State:</Text>
            <Text style={styles.statusValue}>{auctionState.status}</Text>
          </View>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>My Bid:</Text>
            <Text style={[styles.statusValue, styles[`myBid_${auctionState.myBidStatus}`]]}>
              {auctionState.myBidStatus}
            </Text>
          </View>
        </View>
      </View>

      {/* 2. The Proxied Web Environment */}
      <ProxyAuctionWebView
        // Start on Copart Login, our auto-login script immediately posts credentials and pushes the user into G2
        url="https://www.copart.com/login"
        extraInjectedScript={autoLoginInjection}
        onWebSocketMessage={handleWebSocketReceive}
        onJoinAuction={handleJoinAuction}
        onError={(err) => console.error("WebView Proxy Error:", err)}
      />
    </View>
  );
}

const styles = StyleSheet.create<any>({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  statusBar: {
    paddingTop: Platform.OS === 'ios' ? 50 : 20,
    backgroundColor: '#1E293B', // Slate 800
    paddingBottom: 15,
    paddingHorizontal: 20,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  vehicleInfoRow: {
    flexDirection: 'row',
    marginBottom: 15,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#334155', // Slate 700
    alignItems: 'center',
  },
  vehicleImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
    marginRight: 15,
    backgroundColor: '#334155',
  },
  vehicleImagePlaceholder: {
    width: 60,
    height: 60,
    borderRadius: 8,
    marginRight: 15,
    backgroundColor: '#334155',
  },
  vehicleDetails: {
    flex: 1,
  },
  vehicleTitle: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: 'bold',
  },
  vehicleSubTitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  vehicleEstimated: {
    color: '#10B981', // Emerald 500
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  statusRow: {
    width: '48%',
    marginBottom: 5,
  },
  statusLabel: {
    color: '#94A3B8', // Slate 400
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statusValue: {
    color: '#F8FAFC', // Slate 50
    fontSize: 16,
    fontWeight: 'bold',
  },
  myBid_WINNING: {
    color: '#22C55E', // Green
  },
  myBid_OUTBID: {
    color: '#EF4444', // Red
  },
  myBid_PENDING: {
    color: '#F59E0B', // Orange/Yellow
  },
  myBid_NOT_BID: {
    color: '#94A3B8',
  }
});