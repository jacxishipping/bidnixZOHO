import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CopartWebView } from '../../components/auction/CopartWebView';
import { post } from '../../lib/api'; // using the shared API hook/lib or standard fetch
import { useAuthStore } from '../../store/useAuthStore'; // assuming standard zustand

export default function LiveAuctionScreen() {
  const { accountId, lotNumber } = useLocalSearchParams();
  const [sessionData, setSessionData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  // Fetch the secure Copart session with cookies from our backend
  useEffect(() => {
    async function loadSecureSession() {
      try {
        setLoading(true);
        // Using the newly identified copart-session endpoint
        // The mobile interceptor passes the JWT auth token
        const response = await post('/auction-accounts/copart-live/webview-session', {
          accountId,
          lotNumber,
          targetUrl: `https://www.copart.com/lot/${lotNumber}`
        });
        
        setSessionData(response);
      } catch (err: any) {
        setError(err.message || 'Failed to connect to auction server.');
      } finally {
        setLoading(false);
      }
    }
    
    if (accountId && lotNumber) {
      loadSecureSession();
    }
  }, [accountId, lotNumber]);

  const handleBidAttempt = async (amount: number, lot: string) => {
    // This is fired when the injected JS intercepts a Copart click.
    // 1. Mobile app pauses the native UI.
    // 2. Mobile app asks backend: "Can this user bid $5,000 on lot 123?"
    
    Alert.alert(
      "Confirm Bid",
      `Are you sure you want to bid $${amount}?`,
      [
        {
          text: "Cancel",
          style: "cancel"
        },
        { 
          text: "Place Bid", 
          onPress: async () => {
            try {
              // Ask backend queue to place it, or if approved, we send a message back to WebView 
              // to trigger the native hidden JS button.
              // For v1, let's just alert success:
              await post('/auction-accounts/copart-live/bid-check', {
                accountId,
                lotNumber,
                amount
              });
              Alert.alert("Success", "Bid submitted to Copart proxy.");
            } catch (e: any) {
              Alert.alert("Bid Blocked", e.message || "Insufficient funds.");
            }
          }
        }
      ]
    );
  };

  if (error) {
    return (
      <View style={styles.centerContainer}>
        <Ionicons name="alert-circle-outline" size={48} color="#cc0000" />
        <Text style={styles.errorText}>{error}</Text>
        <Text style={styles.actionText} onPress={() => router.back()}>Go Back</Text>
      </View>
    );
  }

  if (loading || !sessionData) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#fcd34d" />
        <Text style={styles.loadingText}>Proxying secure session headers...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Ionicons name="chevron-back" size={24} color="#fff" onPress={() => router.back()} />
        <Text style={styles.headerTitle}>Live Auction: {lotNumber}</Text>
        <Ionicons name="shield-checkmark" size={20} color="#4ade80" />
      </View>
      
      {/* The CopartWebView component handles the JS injection and cookie headers */}
      <CopartWebView 
        initialUrl={sessionData.targetUrl}
        cookies={sessionData.cookies || []}
        onBidAttempt={handleBidAttempt}
        onError={(err) => Alert.alert('WebView Error', err)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d0d0d',
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#0d0d0d',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 50,
    paddingBottom: 15,
    paddingHorizontal: 20,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  loadingText: {
    marginTop: 15,
    color: '#999',
    fontSize: 16,
  },
  errorText: {
    marginTop: 15,
    color: '#ff4444',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 20,
  },
  actionText: {
    color: '#fcd34d',
    fontSize: 16,
    fontWeight: '600',
  }
});