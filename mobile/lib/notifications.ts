import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { post } from './api';

type ExpoNotificationsModule = typeof import('expo-notifications');
type NotificationSubscription = { remove: () => void };

let notificationsModulePromise: Promise<ExpoNotificationsModule | null> | null = null;
let notificationHandlerConfigured = false;

const isExpoGo = () => {
  const executionEnvironment = (Constants as typeof Constants & { executionEnvironment?: string })
    .executionEnvironment;
  const appOwnership = (Constants as typeof Constants & { appOwnership?: string }).appOwnership;

  return executionEnvironment === 'storeClient' || appOwnership === 'expo';
};

export const notificationsSupported = Platform.OS !== 'web' && !isExpoGo();

const getNotificationsModule = () => {
  if (!notificationsSupported) {
    return Promise.resolve(null);
  }

  if (!notificationsModulePromise) {
    notificationsModulePromise = import('expo-notifications');
  }

  return notificationsModulePromise;
};

export const initializeNotifications = async () => {
  const Notifications = await getNotificationsModule();

  if (!Notifications || notificationHandlerConfigured) {
    return;
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
  notificationHandlerConfigured = true;
};

export const setupNotificationChannel = async () => {
  const Notifications = await getNotificationsModule();

  if (Platform.OS === 'android' && Notifications) {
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
  if (!notificationsSupported) {
    return null;
  }

  const Notifications = await getNotificationsModule();

  if (!Notifications) {
    return null;
  }

  await initializeNotifications();
  await setupNotificationChannel();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;

  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') return null;

  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
    const tokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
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

export const addNotificationReceivedListener = (handler: (notification: unknown) => void) =>
  getNotificationsModule().then((Notifications) => {
    if (!Notifications) {
      return null;
    }

    return Notifications.addNotificationReceivedListener(handler) as NotificationSubscription;
  });

export const addNotificationResponseListener = (handler: (response: unknown) => void) =>
  getNotificationsModule().then((Notifications) => {
    if (!Notifications) {
      return null;
    }

    return Notifications.addNotificationResponseReceivedListener(
      handler,
    ) as NotificationSubscription;
  });
