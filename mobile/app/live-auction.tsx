import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ProxyAuctionWebView,
  ProxyAuctionWebViewRef,
} from '../components/auction/ProxyAuctionWebView';
import { useCopartWebviewSession } from '../hooks/useCopartWebviewSession';
import { useCopartWebSocket } from '../hooks/useCopartWebSocket';
import Colors from '../constants/colors';
import Shadows from '../constants/shadows';
import Spacing from '../constants/spacing';
import Typography from '../constants/typography';

type JoinState = 'idle' | 'joining' | 'joined' | 'error';

export default function LiveAuctionScreen() {
  const insets = useSafeAreaInsets();
  const webViewRef = useRef<ProxyAuctionWebViewRef>(null);
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joinedResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { accountId, vehicleId, lotNumber, url, isBiddingActive, yardNumber, laneName } =
    useLocalSearchParams<{
      accountId?: string;
      vehicleId?: string;
      lotNumber?: string;
      url?: string;
      isBiddingActive?: string;
      yardNumber?: string;
      laneName?: string;
    }>();

  const { handleWebSocketReceive } = useCopartWebSocket();
  const [joinState, setJoinState] = useState<JoinState>('idle');
  const normalizedAccountId = accountId?.trim() || undefined;
  const normalizedVehicleId = vehicleId?.trim() || undefined;
  const normalizedLotNumber = lotNumber?.trim() || undefined;
  const normalizedTargetUrl = url?.trim() || undefined;
  const normalizedYardNumber = (yardNumber || '').trim();
  const normalizedLaneName = (laneName || '').trim();
  const shouldShowJoinButton =
    isBiddingActive === '1' && Boolean(normalizedYardNumber || normalizedLaneName);
  const { sessionData, loading, error, recoverExpiredProxySession } = useCopartWebviewSession({
    accountId: normalizedAccountId,
    vehicleId: normalizedVehicleId,
    lotNumber: normalizedLotNumber,
    targetUrl: normalizedTargetUrl,
    enabled: Boolean(normalizedAccountId && normalizedTargetUrl),
  });

  const clearJoinTimers = useCallback(() => {
    if (joinTimeoutRef.current) {
      clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }

    if (joinedResetRef.current) {
      clearTimeout(joinedResetRef.current);
      joinedResetRef.current = null;
    }
  }, []);

  useEffect(
    () => () => {
      clearJoinTimers();
    },
    [clearJoinTimers],
  );

  const autoJoinInjection = useMemo(() => {
    if (isBiddingActive !== '1') {
      return '';
    }

    return `
      window.__JXB_AUTO_JOIN_TARGET__ = {
        yardNumber: ${JSON.stringify(normalizedYardNumber)},
        lane: ${JSON.stringify(normalizedLaneName)},
        enabled: ${JSON.stringify(Boolean(normalizedYardNumber || normalizedLaneName))}
      };
      if (typeof window.__JXB_ATTEMPT_AUTO_JOIN__ === 'function') {
        window.__JXB_ATTEMPT_AUTO_JOIN__();
      }
    `;
  }, [isBiddingActive, normalizedLaneName, normalizedYardNumber]);

  const joinButtonLabel = useMemo(() => {
    if (normalizedYardNumber && normalizedLaneName) {
      return `Join · ${normalizedYardNumber} / ${normalizedLaneName}`;
    }

    if (normalizedYardNumber) {
      return `Join · ${normalizedYardNumber}`;
    }

    if (normalizedLaneName) {
      return `Join · ${normalizedLaneName}`;
    }

    return 'Join Lane';
  }, [normalizedLaneName, normalizedYardNumber]);

  const moveToJoinedState = useCallback(() => {
    clearJoinTimers();
    setJoinState('joined');
    joinedResetRef.current = setTimeout(() => {
      joinedResetRef.current = null;
      setJoinState('idle');
    }, 3000);
  }, [clearJoinTimers]);

  const moveToErrorState = useCallback(() => {
    clearJoinTimers();
    setJoinState('error');
  }, [clearJoinTimers]);

  const handleJoinAuction = useCallback(
    (auctionId: string, lane: string, continueJoin: () => void) => {
      console.log('[User UI Click] Asking RN to join Auction', auctionId, 'on Lane', lane);
      continueJoin();
    },
    [],
  );

  const handleNativeJoinPress = useCallback(() => {
    if (!shouldShowJoinButton || joinState === 'joining') {
      return;
    }

    if (!webViewRef.current) {
      setJoinState('error');
      return;
    }

    clearJoinTimers();
    setJoinState('joining');
    joinTimeoutRef.current = setTimeout(() => {
      joinTimeoutRef.current = null;
      setJoinState((currentState) => (currentState === 'joining' ? 'error' : currentState));
    }, 5000);

    webViewRef.current.triggerJoin({
      yardNumber: normalizedYardNumber || undefined,
      lane: normalizedLaneName || undefined,
    });
  }, [clearJoinTimers, joinState, normalizedLaneName, normalizedYardNumber, shouldShowJoinButton]);

  const handleWebViewError = useCallback(
    (error: string) => {
      console.error('WebView Proxy Error:', error);
      moveToErrorState();
    },
    [moveToErrorState],
  );

  const handleProxySessionExpired = useCallback(() => {
    clearJoinTimers();
    const recovered = recoverExpiredProxySession();

    if (!recovered) {
      setJoinState('error');
    }

    return recovered;
  }, [clearJoinTimers, recoverExpiredProxySession]);

  const joinButtonText = useMemo(() => {
    if (joinState === 'joining') {
      return 'Joining...';
    }

    if (joinState === 'joined') {
      return 'Joined';
    }

    if (joinState === 'error') {
      return 'Retry';
    }

    return joinButtonLabel;
  }, [joinButtonLabel, joinState]);

  const renderJoinButtonIcon = () => {
    if (joinState === 'joining') {
      return <ActivityIndicator size="small" color={Colors.textInverse} />;
    }

    if (joinState === 'joined') {
      return <Ionicons name="checkmark-circle" size={18} color={Colors.success} />;
    }

    if (joinState === 'error') {
      return <Ionicons name="alert-circle-outline" size={18} color={Colors.danger} />;
    }

    return <Ionicons name="radio-outline" size={18} color={Colors.textInverse} />;
  };

  return (
    <View style={styles.container}>
      {!error && (loading || !sessionData) ? (
        <View style={styles.feedbackWrap}>
          <View style={styles.feedbackCard}>
            <View style={styles.feedbackIconWrap}>
              <ActivityIndicator size="large" color={Colors.highlightSoft} />
            </View>
            <Text style={styles.feedbackTitle}>Preparing secure lane</Text>
            <Text style={styles.feedbackText}>
              Establishing the authenticated Copart WebView session before entering the live
              auction.
            </Text>
          </View>
        </View>
      ) : null}

      {error ? (
        <View style={styles.feedbackWrap}>
          <View style={styles.feedbackCard}>
            <View style={styles.feedbackIconWrap}>
              <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
            </View>
            <Text style={styles.feedbackTitle}>Secure lane unavailable</Text>
            <Text style={styles.feedbackText}>{error}</Text>
          </View>
        </View>
      ) : null}

      {sessionData ? (
        <ProxyAuctionWebView
          ref={webViewRef}
          url={sessionData.proxyUrl}
          cookies={sessionData.cookies}
          extraInjectedScript={autoJoinInjection}
          onWebSocketMessage={handleWebSocketReceive}
          onJoinAuction={handleJoinAuction}
          onError={handleWebViewError}
          onProxySessionExpired={handleProxySessionExpired}
          messageHandlers={{
            JOIN_AUCTION_CLICK: () => {
              moveToJoinedState();
            },
            error_detected: () => {
              moveToErrorState();
            },
          }}
        />
      ) : null}

      {sessionData && shouldShowJoinButton ? (
        <TouchableOpacity
          activeOpacity={0.92}
          disabled={joinState === 'joining'}
          onPress={handleNativeJoinPress}
          style={[
            styles.joinButton,
            { bottom: insets.bottom + Spacing.lg },
            joinState === 'joining' && styles.joinButtonJoining,
            joinState === 'joined' && styles.joinButtonJoined,
            joinState === 'error' && styles.joinButtonError,
          ]}
        >
          <View style={styles.joinButtonContent}>
            {renderJoinButtonIcon()}
            <Text numberOfLines={1} style={styles.joinButtonText}>
              {joinButtonText}
            </Text>
          </View>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  feedbackWrap: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    backgroundColor: Colors.overlayHeavy,
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusLg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xxl,
    alignItems: 'center',
    gap: Spacing.md,
    ...Shadows.float,
  },
  feedbackIconWrap: {
    width: 56,
    height: 56,
    borderRadius: Spacing.cardRadiusSm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    ...Typography.h3,
    color: Colors.slate,
    textAlign: 'center',
  },
  feedbackText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  joinButton: {
    position: 'absolute',
    left: Spacing.xl,
    right: Spacing.xl,
    minHeight: Spacing.btnH,
    borderRadius: Spacing.cardRadiusLg,
    backgroundColor: Colors.highlight,
    borderWidth: 1,
    borderColor: Colors.highlight,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    justifyContent: 'center',
    ...Shadows.float,
  },
  joinButtonJoining: {
    backgroundColor: Colors.brandBlueDark,
    borderColor: Colors.brandBlueDark,
  },
  joinButtonJoined: {
    backgroundColor: Colors.successDark,
    borderColor: Colors.successDark,
  },
  joinButtonError: {
    backgroundColor: Colors.dangerDark,
    borderColor: Colors.dangerDark,
  },
  joinButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  joinButtonText: {
    ...Typography.h5,
    color: Colors.textInverse,
    flexShrink: 1,
  },
});
