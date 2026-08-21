import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';
import {
  addNotificationResponseListener,
  initializeNotifications,
  registerForPushNotifications,
  savePushTokenToServer,
} from '@/lib/notifications';
import { navigateFromAlert } from '@/lib/alert-navigation';
import { initMobileSentry } from '@/lib/sentry';
import { CopartWebviewSessionKeepWarm } from '@/components/auth/copart-webview-session-keep-warm';

SplashScreen.preventAutoHideAsync();
// Fire-and-forget; no-op until @sentry/react-native is installed and
// EXPO_PUBLIC_SENTRY_DSN is set.
void initMobileSentry();

export default function RootLayout() {
  const router = useRouter();
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    restoreSession().finally(() => SplashScreen.hideAsync());
  }, [restoreSession]);

  useEffect(() => {
    void initializeNotifications();
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;

    void registerForPushNotifications().then((pushToken) => {
      if (!active || !pushToken) {
        return;
      }

      void savePushTokenToServer(pushToken);
    });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    let active = true;
    let subscription: { remove: () => void } | null = null;

    void addNotificationResponseListener((response: any) => {
      const data = response?.notification?.request?.content?.data ?? {};
      const type = typeof data.type === 'string' ? data.type : null;
      navigateFromAlert(router as never, { type, data });
    }).then((nextSubscription) => {
      if (!active) {
        nextSubscription?.remove();
        return;
      }

      subscription = nextSubscription;
    });

    return () => {
      active = false;
      subscription?.remove();
    };
  }, [router]);

  if (!hydrated) {
    return (
      <GestureHandlerRootView style={styles.loaderRoot}>
        <StatusBar style="dark" backgroundColor={Colors.background} />
        <View style={styles.loaderCard}>
          <View style={styles.loaderBadge}>
            <Text style={styles.loaderBadgeText}>JXBidding</Text>
          </View>
          <ActivityIndicator size="small" color={Colors.highlightSoft} />
          <Text style={styles.loaderTitle}>Preparing mobile workspace</Text>
          <Text style={styles.loaderText}>
            Restoring your session and route access before the app opens.
          </Text>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" backgroundColor={Colors.background} />
      <CopartWebviewSessionKeepWarm />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
      </Stack>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loaderRoot: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  loaderCard: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 24,
    paddingVertical: 28,
    borderRadius: 12,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  loaderBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  loaderBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.highlightSoft,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  loaderTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: Colors.slate,
    textAlign: 'center',
  },
  loaderText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
