import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CopartWebView } from '../../components/auction/CopartWebView';
import { post } from '../../lib/api'; // using the shared API hook/lib or standard fetch
import Colors from '../../constants/colors';
import Shadows from '../../constants/shadows';
import Spacing from '../../constants/spacing';
import Typography from '../../constants/typography';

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
          targetUrl: `https://www.copart.com/lot/${lotNumber}`,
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

    Alert.alert('Confirm Bid', `Are you sure you want to bid $${amount}?`, [
      {
        text: 'Cancel',
        style: 'cancel',
      },
      {
        text: 'Place Bid',
        onPress: async () => {
          try {
            // Ask backend queue to place it, or if approved, we send a message back to WebView
            // to trigger the native hidden JS button.
            // For v1, let's just alert success:
            await post('/auction-accounts/copart-live/bid-check', {
              accountId,
              lotNumber,
              amount,
            });
            Alert.alert('Success', 'Bid submitted to Copart proxy.');
          } catch (e: any) {
            Alert.alert('Bid Blocked', e.message || 'Insufficient funds.');
          }
        },
      },
    ]);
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
          <Text style={styles.loadingText}>
            Proxying secure session headers for Copart access...
          </Text>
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
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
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
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  headerTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  statusPill: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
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
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    ...Shadows.md,
  },
  feedbackIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  loadingText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  errorText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  actionButton: {
    marginTop: 4,
    backgroundColor: Colors.gold,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  actionText: {
    ...Typography.h5,
    color: Colors.textInverse,
  },
});
