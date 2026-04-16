import { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';
import { addNotificationResponseListener, registerForPushNotifications, savePushTokenToServer } from '@/lib/notifications';
import { navigateFromAlert } from '@/lib/alert-navigation';

SplashScreen.preventAutoHideAsync();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export default function RootLayout() {
  const router = useRouter();
  const restoreSession = useAuthStore((s) => s.restoreSession);
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    restoreSession().finally(() => SplashScreen.hideAsync());
  }, [restoreSession]);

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
    const subscription = addNotificationResponseListener((response: any) => {
      const data = response?.notification?.request?.content?.data ?? {};
      const type = typeof data.type === 'string' ? data.type : null;
      navigateFromAlert(router as never, { type, data });
    });

    return () => {
      subscription.remove();
    };
  }, [router]);

  if (!hydrated) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" backgroundColor={Colors.background} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
      </Stack>
    </GestureHandlerRootView>
  );
}
