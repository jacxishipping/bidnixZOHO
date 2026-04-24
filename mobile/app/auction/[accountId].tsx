import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CopartWebView } from '../../components/auction/CopartWebView';
import { post } from '../../lib/api'; // using the shared API hook/lib or standard fetch
import Colors from '../../constants/colors';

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
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
          </View>
          <Text style={styles.feedbackTitle}>Secure auction unavailable</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.actionButton} onPress={() => router.back()}>
            <Text style={styles.actionText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (loading || !sessionData) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
          </View>
          <Text style={styles.feedbackTitle}>Preparing secure session</Text>
          <Text style={styles.loadingText}>Proxying secure session headers for Copart access...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.headerEyebrow}>Secure lane</Text>
          <Text style={styles.headerTitle}>Live Auction: {lotNumber}</Text>
        </View>
        <View style={styles.statusPill}>
          <Ionicons name="shield-checkmark" size={16} color={Colors.highlightSoft} />
        </View>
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
    backgroundColor: Colors.background,
  },
  centerContainer: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 18,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  headerEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  headerTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  statusPill: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.16)',
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  feedbackIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  loadingText: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  errorText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  actionButton: {
    marginTop: 4,
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  actionText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});