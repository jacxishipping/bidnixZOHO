import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { post } from './api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export const setupNotificationChannel = async () => {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('bids', {
      name: 'Bid Updates',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#d4a017',
    });
    await Notifications.setNotificationChannelAsync('invoices', {
      name: 'Invoice Ready',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    await Notifications.setNotificationChannelAsync('alerts', {
      name: 'Broker Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 100, 200],
    });
  }
};

export const registerForPushNotifications = async (): Promise<string | null> => {
  await setupNotificationChannel();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;

  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') return null;

  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId
      ?? Constants.easConfig?.projectId
      ?? undefined;
    const tokenData = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return tokenData.data;
  } catch {
    return null;
  }
};

export const savePushTokenToServer = async (token: string): Promise<void> => {
  try {
    await post('/notifications/push-token', { token, platform: Platform.OS });
  } catch {
    // non-critical during local development
  }
};

export const addNotificationReceivedListener = (
  handler: (notification: unknown) => void,
) => Notifications.addNotificationReceivedListener(handler);

export const addNotificationResponseListener = (
  handler: (response: unknown) => void,
) => Notifications.addNotificationResponseReceivedListener(handler);
