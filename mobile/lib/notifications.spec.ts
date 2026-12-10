const mockConstants: Record<string, unknown> = {
  expoConfig: { extra: { eas: { projectId: 'project-1' } } },
};

const mockPlatform = { OS: 'ios' as string };

const mockNotifications = {
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  AndroidImportance: { HIGH: 'high', DEFAULT: 'default' },
};

const mockPost = jest.fn();

jest.mock('expo-constants', () => ({ __esModule: true, default: mockConstants }), {
  virtual: true,
});
jest.mock('react-native', () => ({ Platform: mockPlatform }), { virtual: true });
jest.mock('expo-notifications', () => mockNotifications, { virtual: true });
jest.mock('./api', () => ({ post: mockPost }), { virtual: true });

type NotificationsModule = typeof import('./notifications');

const loadNotifications = (): NotificationsModule => {
  let notifications!: NotificationsModule;
  jest.isolateModules(() => {
    notifications = require('./notifications') as NotificationsModule;
  });
  return notifications;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'ios';
  delete mockConstants.executionEnvironment;
  delete mockConstants.appOwnership;
  mockConstants.expoConfig = { extra: { eas: { projectId: 'project-1' } } };
  delete mockConstants.easConfig;
});

describe('notificationsSupported', () => {
  it('is true on native outside Expo Go', () => {
    expect(loadNotifications().notificationsSupported).toBe(true);
  });

  it('is false on web', () => {
    mockPlatform.OS = 'web';

    expect(loadNotifications().notificationsSupported).toBe(false);
  });

  it('is false in Expo Go', () => {
    mockConstants.executionEnvironment = 'storeClient';

    expect(loadNotifications().notificationsSupported).toBe(false);
  });

  it('is false for legacy Expo Go ownership', () => {
    mockConstants.appOwnership = 'expo';

    expect(loadNotifications().notificationsSupported).toBe(false);
  });
});

describe('initializeNotifications', () => {
  it('configures the handler once', async () => {
    const notifications = loadNotifications();

    await notifications.initializeNotifications();
    await notifications.initializeNotifications();

    expect(mockNotifications.setNotificationHandler).toHaveBeenCalledTimes(1);
    const handler = mockNotifications.setNotificationHandler.mock.calls[0][0] as {
      handleNotification: () => Promise<Record<string, boolean>>;
    };

    await expect(handler.handleNotification()).resolves.toEqual({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    });
  });

  it('does nothing when notifications are unsupported', async () => {
    mockPlatform.OS = 'web';
    const notifications = loadNotifications();

    await notifications.initializeNotifications();

    expect(mockNotifications.setNotificationHandler).not.toHaveBeenCalled();
  });
});

describe('setupNotificationChannel', () => {
  it('creates the bid, invoice and alert channels on Android', async () => {
    mockPlatform.OS = 'android';
    const notifications = loadNotifications();

    await notifications.setupNotificationChannel();

    expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledTimes(3);
    expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith('bids', {
      name: 'Bid Updates',
      importance: 'high',
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#d4a017',
    });
    expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith('invoices', {
      name: 'Invoice Ready',
      importance: 'default',
    });
    expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith('alerts', {
      name: 'Broker Alerts',
      importance: 'high',
      vibrationPattern: [0, 200, 100, 200],
    });
  });

  it('does nothing on iOS', async () => {
    const notifications = loadNotifications();

    await notifications.setupNotificationChannel();

    expect(mockNotifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('registerForPushNotifications', () => {
  it('returns null when unsupported', async () => {
    mockPlatform.OS = 'web';
    const notifications = loadNotifications();

    await expect(notifications.registerForPushNotifications()).resolves.toBeNull();
    expect(mockNotifications.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('reuses an already granted permission and returns the token', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockNotifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[1]' });
    const notifications = loadNotifications();

    await expect(notifications.registerForPushNotifications()).resolves.toBe(
      'ExponentPushToken[1]',
    );

    expect(mockNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: 'project-1',
    });
    expect(mockNotifications.setNotificationHandler).toHaveBeenCalled();
  });

  it('requests permission when not granted and returns null if denied', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    mockNotifications.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    const notifications = loadNotifications();

    await expect(notifications.registerForPushNotifications()).resolves.toBeNull();
    expect(mockNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('falls back to the easConfig project id', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockNotifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'token' });
    mockConstants.expoConfig = {};
    mockConstants.easConfig = { projectId: 'eas-project' };

    await loadNotifications().registerForPushNotifications();

    expect(mockNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: 'eas-project',
    });
  });

  it('omits the options when no project id is configured', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockNotifications.getExpoPushTokenAsync.mockResolvedValue({ data: 'token' });
    mockConstants.expoConfig = {};

    await loadNotifications().registerForPushNotifications();

    expect(mockNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith(undefined);
  });

  it('returns null when the push token cannot be fetched', async () => {
    mockNotifications.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    mockNotifications.getExpoPushTokenAsync.mockRejectedValue(new Error('no token'));
    const notifications = loadNotifications();

    await expect(notifications.registerForPushNotifications()).resolves.toBeNull();
  });
});

describe('savePushTokenToServer', () => {
  it('posts the token with the platform', async () => {
    mockPlatform.OS = 'android';
    const notifications = loadNotifications();

    await notifications.savePushTokenToServer('token');

    expect(mockPost).toHaveBeenCalledWith('/notifications/push-token', {
      token: 'token',
      platform: 'android',
    });
  });

  it('swallows upload failures', async () => {
    mockPost.mockRejectedValueOnce(new Error('offline'));
    const notifications = loadNotifications();

    await expect(notifications.savePushTokenToServer('token')).resolves.toBeUndefined();
  });
});

describe('notification listeners', () => {
  it('subscribes to received notifications', async () => {
    const subscription = { remove: jest.fn() };
    mockNotifications.addNotificationReceivedListener.mockReturnValue(subscription);
    const notifications = loadNotifications();
    const handler = jest.fn();

    await expect(notifications.addNotificationReceivedListener(handler)).resolves.toBe(
      subscription,
    );
    expect(mockNotifications.addNotificationReceivedListener).toHaveBeenCalledWith(handler);
  });

  it('subscribes to notification responses', async () => {
    const subscription = { remove: jest.fn() };
    mockNotifications.addNotificationResponseReceivedListener.mockReturnValue(subscription);
    const notifications = loadNotifications();
    const handler = jest.fn();

    await expect(notifications.addNotificationResponseListener(handler)).resolves.toBe(
      subscription,
    );
    expect(mockNotifications.addNotificationResponseReceivedListener).toHaveBeenCalledWith(handler);
  });

  it('returns null when notifications are unsupported', async () => {
    mockPlatform.OS = 'web';
    const notifications = loadNotifications();

    await expect(notifications.addNotificationReceivedListener(jest.fn())).resolves.toBeNull();
    await expect(notifications.addNotificationResponseListener(jest.fn())).resolves.toBeNull();
  });
});
