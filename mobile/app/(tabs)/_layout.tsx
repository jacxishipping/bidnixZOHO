import { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGet } from '@/hooks/useApi';
import { canAccessRealtimeCopartAuctions, isMobileAllowedRole } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import Colors from '@/constants/colors';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

function TabIcon({
  name,
  focused,
  prominent = false,
}: {
  name: IoniconName;
  focused: boolean;
  prominent?: boolean;
}) {
  return (
    <View
      style={[
        tabIconStyles.wrap,
        prominent && tabIconStyles.wrapProminent,
        focused && (prominent ? tabIconStyles.wrapProminentActive : tabIconStyles.wrapActive),
      ]}
    >
      <Ionicons
        name={focused ? name : (`${name}-outline` as IoniconName)}
        size={prominent ? 21 : 20}
        color={
          prominent && focused
            ? Colors.slate
            : focused
              ? Colors.highlightSoft
              : prominent
                ? Colors.highlightSoft
                : Colors.textSecondary
        }
      />
    </View>
  );
}

const tabIconStyles = StyleSheet.create({
  wrap: {
    width: 44,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.20)',
  },
  wrapProminent: {
    backgroundColor: 'rgba(212,160,23,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.32)',
  },
  wrapProminentActive: {
    backgroundColor: Colors.gold,
    borderWidth: 1,
    borderColor: Colors.goldDark,
  },
});

export default function TabsLayout() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const { data: unreadAlerts, refresh: refreshUnreadAlerts } = useGet<{ id: string }>(
    '/notifications',
    {
      pageSize: 1,
      params: { unreadOnly: true },
    },
  );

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
  const canJoinLiveAuctions = canAccessRealtimeCopartAuctions(user?.role);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: {
          backgroundColor: Colors.background,
          paddingBottom: Spacing.tabBarH + Spacing.tabBarBottom,
        },
        tabBarStyle: {
          position: 'absolute',
          left: 12,
          right: 12,
          bottom: Spacing.tabBarBottom,
          // Keep the translucent background here; platform-specific backdrop blur can layer on top if needed.
          backgroundColor: Colors.tabBarBackground,
          borderTopColor: Colors.tabBarBorder,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: Colors.borderSubtle,
          height: Spacing.tabBarH,
          paddingBottom: 12,
          paddingTop: 10,
          borderRadius: 16,
          shadowColor: Colors.slate,
          shadowOpacity: 0.1,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: -4 },
          elevation: 16,
        },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: Colors.highlightSoft,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarItemStyle: {
          paddingVertical: 2,
        },
        tabBarLabelStyle: {
          ...Typography.labelSm,
          fontSize: 10,
          marginTop: 2,
          letterSpacing: 0.3,
        },
        tabBarBadgeStyle: {
          backgroundColor: Colors.highlightSoft,
          color: Colors.textInverse,
          fontSize: 9,
          fontWeight: '700',
          minWidth: 18,
          height: 18,
          borderRadius: 9,
        },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="grid" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="search" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="lots"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="live-bidding"
        options={
          canJoinLiveAuctions
            ? {
                title: 'Auctions',
                tabBarIcon: ({ focused }: { focused: boolean }) => (
                  <TabIcon name="radio" focused={focused} prominent />
                ),
              }
            : {
                href: null,
              }
        }
      />
      <Tabs.Screen
        name="bids"
        options={
          canJoinLiveAuctions
            ? {
                href: null,
              }
            : {
                title: 'My Bids',
                tabBarIcon: ({ focused }: { focused: boolean }) => (
                  <TabIcon name="flash" focused={focused} prominent />
                ),
              }
        }
      />
      <Tabs.Screen
        name="watchlist"
        options={{
          title: 'Watchlist',
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="star" focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          href: null,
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
          tabBarIcon: ({ focused }: { focused: boolean }) => (
            <TabIcon name="notifications" focused={focused} />
          ),
          tabBarBadge: unreadBadge,
        }}
      />
    </Tabs>
  );
}
