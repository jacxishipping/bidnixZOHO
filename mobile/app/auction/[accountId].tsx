import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Alert, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CopartBidAttempt,
  CopartBidAttemptControls,
  CopartWebView,
  CopartWebViewRef,
} from '../../components/auction/CopartWebView';
import { useCopartWebviewSession } from '../../hooks/useCopartWebviewSession';
import { post } from '../../lib/api'; // using the shared API hook/lib or standard fetch
import Colors from '../../constants/colors';
import Shadows from '../../constants/shadows';
import Spacing from '../../constants/spacing';
import Typography from '../../constants/typography';

type CopartMobileBidValidationResult = {
  accountId: string;
  vehicleId: string | null;
  lotNumber: string;
  amount: number;
  allowed: boolean;
  message: string;
  maxAllowedAmount: number | null;
  remainingDailyBids: number | null;
};

const formatMoney = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export default function LiveAuctionScreen() {
  const webViewRef = useRef<CopartWebViewRef>(null);
  const { accountId, lotNumber, vehicleId } = useLocalSearchParams<{
    accountId?: string;
    lotNumber?: string;
    vehicleId?: string;
  }>();
  const router = useRouter();
  const normalizedAccountId = accountId?.trim() || undefined;
  const normalizedLotNumber = lotNumber?.trim() || undefined;
  const normalizedVehicleId = vehicleId?.trim() || undefined;
  const fallbackTargetUrl = useMemo(
    () => (normalizedLotNumber ? `https://www.copart.com/lot/${normalizedLotNumber}` : undefined),
    [normalizedLotNumber],
  );
  const { sessionData, loading, error, recoverExpiredProxySession } = useCopartWebviewSession({
    accountId: normalizedAccountId,
    vehicleId: normalizedVehicleId,
    lotNumber: normalizedLotNumber,
    targetUrl: fallbackTargetUrl,
    enabled: Boolean(normalizedAccountId && normalizedLotNumber),
  });

  const handleBidAttempt = useCallback(
    async (attempt: CopartBidAttempt, controls: CopartBidAttemptControls) => {
      if (!normalizedAccountId) {
        controls.cancelBid();
        Alert.alert(
          'Unavailable',
          'The secure auction session is missing the account context required to validate this bid.',
        );
        return;
      }

      try {
        const validation = await post<
          CopartMobileBidValidationResult,
          {
            accountId: string;
            vehicleId?: string;
            lotNumber: string;
            amount: number;
            targetUrl?: string;
          }
        >('/auction-accounts/copart-live/bid-check', {
          accountId: normalizedAccountId,
          ...(attempt.vehicleId || normalizedVehicleId
            ? { vehicleId: attempt.vehicleId || normalizedVehicleId }
            : {}),
          lotNumber: attempt.lotNumber,
          amount: attempt.amount,
          targetUrl: attempt.currentUrl || sessionData?.targetUrl || fallbackTargetUrl,
        });

        if (!validation.allowed) {
          controls.cancelBid();
          Alert.alert('Bid Blocked', validation.message);
          return;
        }

        Alert.alert(
          'Confirm Bid',
          `Place ${formatMoney(attempt.amount)} on lot ${attempt.lotNumber}?`,
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => {
                controls.cancelBid();
              },
            },
            {
              text: 'Place Bid',
              onPress: () => {
                const continued = controls.continueBid();

                if (!continued) {
                  Alert.alert(
                    'Session mismatch',
                    'The secure Copart bid button is no longer available. Refresh the lane and try again.',
                  );
                  return;
                }

                Alert.alert(
                  'Bid Submitted to Copart',
                  `Copart has resumed the native confirmation flow for lot ${attempt.lotNumber}. Complete any final prompts shown in the secure lane.`,
                );
              },
            },
          ],
        );
      } catch (bidError: any) {
        controls.cancelBid();
        Alert.alert(
          'Bid Blocked',
          bidError?.message || 'Unable to validate this secure WebView bid right now.',
        );
      }
    },
    [fallbackTargetUrl, normalizedAccountId, normalizedVehicleId, sessionData?.targetUrl],
  );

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
        ref={webViewRef}
        initialUrl={sessionData.proxyUrl}
        cookies={sessionData.cookies || []}
        lotNumber={normalizedLotNumber}
        vehicleId={normalizedVehicleId ?? null}
        onBidAttempt={handleBidAttempt}
        onError={(err) => Alert.alert('WebView Error', err)}
        onProxySessionExpired={recoverExpiredProxySession}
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
