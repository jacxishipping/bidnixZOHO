import { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

function TabIcon({ name, focused }: { name: IoniconName; focused: boolean }) {
  return (
    <View style={[tabIconStyles.wrap, focused && tabIconStyles.wrapActive]}>
      <Ionicons
        name={focused ? name : (`${name}-outline` as IoniconName)}
        size={18}
        color={focused ? Colors.highlightSoft : Colors.textSecondary}
      />
    </View>
  );
}

const tabIconStyles = StyleSheet.create({
  wrap: {
    width: 36,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});

export default function TabsLayout() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const { data: unreadAlerts, refresh: refreshUnreadAlerts } = useGet<{ id: string }>('/notifications', {
    pageSize: 1,
    params: { unreadOnly: true },
  });

  useEffect(() => {
    const timer = setInterval(refreshUnreadAlerts, 30000);
    return () => clearInterval(timer);
  }, [refreshUnreadAlerts]);

  if (!token) {
    return <Redirect href="/(auth)/login" />;
  }

  const unreadCount = unreadAlerts?.total ?? 0;
  const unreadBadge = unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: Colors.background,
        },
        tabBarStyle: {
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 10,
          backgroundColor: Colors.card,
          borderTopColor: Colors.border,
          borderTopWidth: 1,
          borderWidth: 1,
          borderColor: Colors.border,
          height: 64,
          paddingBottom: 8,
          paddingTop: 7,
          borderRadius: 20,
          shadowColor: Colors.shadowDark,
          shadowOpacity: 0.26,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
          elevation: 14,
        },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: Colors.highlightSoft,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarItemStyle: {
          paddingVertical: 1,
        },
        tabBarLabelStyle: {
          fontSize: 8,
          fontWeight: '700',
          marginTop: 0,
          letterSpacing: 0.4,
        },
        tabBarBadgeStyle: {
          backgroundColor: Colors.highlightSoft,
          color: Colors.background,
          fontSize: 9,
          fontWeight: '800',
          minWidth: 16,
          height: 16,
          borderRadius: 8,
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="grid" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="lots"
        options={{
          title: 'Lots',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="car" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="live-bidding"
        options={{
          title: 'Live',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="flash" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="bids"
        options={{
          title: 'Bids',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="pricetag" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          title: user?.role === 'customer' ? 'Purchases' : 'Won',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="receipt" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          href: user?.role === 'customer' ? undefined : null,
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="person" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="auction-accounts"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="watchlist"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="notifications" focused={focused} />,
          tabBarBadge: unreadBadge,
        }}
      />
    </Tabs>
  );
}
