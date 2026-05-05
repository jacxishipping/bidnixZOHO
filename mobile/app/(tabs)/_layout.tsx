import { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGet } from '@/hooks/useApi';
import { CopartWebviewSessionKeepWarm } from '@/components/auth/copart-webview-session-keep-warm';
import { canAccessRealtimeCopartAuctions, isMobileAllowedRole } from '@/lib/role-access';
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
    width: 38,
    height: 30,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.16)',
  },
});

export default function TabsLayout() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const isCustomer = user?.role === 'customer';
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

  if (user && !isMobileAllowedRole(user.role)) {
    return <Redirect href="/(auth)/login" />;
  }

  const unreadCount = unreadAlerts?.total ?? 0;
  const unreadBadge = unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : undefined;

  return (
    <>
      <CopartWebviewSessionKeepWarm />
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
          backgroundColor: Colors.tabBarBackground,
          borderTopColor: Colors.tabBarBorder,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: Colors.tabBarBorder,
          height: 68,
          paddingBottom: 9,
          paddingTop: 8,
          borderRadius: 22,
          shadowColor: Colors.shadowDark,
          shadowOpacity: 1,
          shadowRadius: 22,
          shadowOffset: { width: 0, height: 10 },
          elevation: 10,
        },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: Colors.highlightSoft,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarItemStyle: {
          paddingVertical: 1,
        },
        tabBarLabelStyle: {
          fontSize: 9,
          fontWeight: '700',
          marginTop: 1,
          letterSpacing: 0.25,
        },
        tabBarBadgeStyle: {
          backgroundColor: Colors.highlightSoft,
          color: Colors.textInverse,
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
          title: user?.role === 'customer' ? 'Vehicles' : 'Inventory',
          href: isCustomer ? null : undefined,
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="car" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="live-bidding"
        options={{
          title: 'Live',
          href: canAccessRealtimeCopartAuctions(user?.role) ? undefined : null,
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="flash" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="watchlist"
        options={{
          title: 'Watchlist',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="star" focused={focused} />,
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
          title: isCustomer ? 'Statement' : 'Purchases',
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="receipt" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Profile',
          href: isCustomer ? undefined : null,
          tabBarIcon: ({ focused }: { focused: boolean }) => <TabIcon name="person-circle" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="customers"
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
    </>
  );
}
