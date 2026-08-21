import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGet } from '@/hooks/useApi';
import { canAccessRealtimeCopartAuctions } from '@/lib/role-access';
import { useAuthStore } from '@/store/auth-store';
import { DashboardSkeleton } from '@/components/LoadingSkeletons';
import ProgressiveImage from '@/components/ProgressiveImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';
import MobileHeader from '@/components/MobileHeader';

type DashboardSummary = {
  totalBids: number;
  wonBids: number;
  activeLots: number;
  openBids: number;
  totalSpent: number;
  totalVehicles: number;
  wonPurchases: number;
};

type RecentBid = {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  vehicleId: string;
  submittedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  vehicle?: {
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
    imageUrl?: string | null;
    auctionDate?: string | null;
    location?: string | null;
  };
  customer?: {
    id: string;
    name: string;
  } | null;
};

type DashboardVehicle = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  status: string;
  imageUrl?: string | null;
  saleTitle?: string | null;
  location?: string | null;
  auctionDate?: string | null;
  estimatedValue?: number | null;
};

type Purchase = {
  id: string;
  totalCost: number;
  purchaseDate: string;
  status: string;
  vehicle?: {
    id: string;
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
  };
};

type NotificationItem = {
  id: string;
};

function formatMoney(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toLocaleString()}`;
}

function vehicleName(vehicle?: {
  year?: number | null;
  make?: string | null;
  model?: string | null;
}) {
  return [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(' ');
}

function cleanSaleTitle(value?: string | null) {
  return value?.replace(/\s*\|\s*Copart$/i, '').trim() ?? null;
}

function formatStatusLabel(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function relativeAuctionLabel(value?: string | null) {
  if (!value) {
    return 'No sale date';
  }

  const diff = new Date(value).getTime() - Date.now();
  const days = Math.round(diff / 86_400_000);

  if (Number.isNaN(days)) {
    return 'No sale date';
  }

  if (days === 0) {
    return 'Today';
  }

  if (days === 1) {
    return 'Tomorrow';
  }

  if (days > 1) {
    return `In ${days} days`;
  }

  if (days === -1) {
    return 'Yesterday';
  }

  return `${Math.abs(days)} days ago`;
}

function getDashboardCopy(role: string | undefined) {
  if (role === 'customer') {
    return {
      refreshWhileLoading: 'Refreshing customer workspace...',
      refreshFallback: 'Customer vehicle workspace',
      inventoryTile: 'Vehicles',
      inventorySearchTile: 'Vehicle Search',
      recentInventoryTile: 'Recent Vehicles',
      savedSearchesTile: 'Saved Vehicles',
      purchasesTile: 'Purchases',
      drawerInventorySearch: 'Vehicle Search',
      drawerRecentInventory: 'Recent Vehicles',
      drawerSavedSearches: 'Saved Vehicles',
      drawerWon: 'Purchases',
      drawerLost: 'Lost Bids',
      recommendedEmpty: 'No vehicle records available yet.',
      helpTitle: 'Customer workspace',
    };
  }

  if (role === 'dealer') {
    return {
      refreshWhileLoading: 'Refreshing dealer workspace...',
      refreshFallback: 'Dealer inventory workspace',
      inventoryTile: 'Inventory',
      inventorySearchTile: 'Inventory Search',
      recentInventoryTile: 'Recent Inventory',
      savedSearchesTile: 'Saved Inventory',
      purchasesTile: 'Purchases',
      drawerInventorySearch: 'Inventory Search',
      drawerRecentInventory: 'Recent Inventory',
      drawerSavedSearches: 'Saved Inventory',
      drawerWon: 'Purchases',
      drawerLost: 'Lost Bids',
      recommendedEmpty: 'No inventory records available yet.',
      helpTitle: 'Dealer workspace',
    };
  }

  return {
    refreshWhileLoading: 'Refreshing broker workspace...',
    refreshFallback: 'Broker inventory workspace',
    inventoryTile: 'Inventory',
    inventorySearchTile: 'Inventory Search',
    recentInventoryTile: 'Recent Inventory',
    savedSearchesTile: 'Saved Inventory',
    purchasesTile: 'Purchases',
    drawerInventorySearch: 'Inventory Search',
    drawerRecentInventory: 'Recent Inventory',
    drawerSavedSearches: 'Saved Inventory',
    drawerWon: 'Purchases',
    drawerLost: 'Lost Bids',
    recommendedEmpty: 'No inventory records available yet.',
    helpTitle: 'Broker workspace',
  };
}

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const logout = useAuthStore((state) => state.logout);
  const verifyLogoutCode = useAuthStore((state) => state.verifyLogoutCode);
  const user = useAuthStore((state) => state.user);
  const isCustomer = user?.role === 'customer';
  const canAccessLiveCopart = canAccessRealtimeCopartAuctions(user?.role);
  const dashboardCopy = useMemo(() => getDashboardCopy(user?.role), [user?.role]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'recommended'>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [menuVisible, setMenuVisible] = useState(false);
  const [logoutCodeVisible, setLogoutCodeVisible] = useState(false);
  const [logoutCodeInput, setLogoutCodeInput] = useState('');
  const [logoutCodeError, setLogoutCodeError] = useState('');
  const [logoutCodeLoading, setLogoutCodeLoading] = useState(false);

  const {
    data: bidsData,
    error: bidsError,
    refreshing: bidsRefreshing,
    initialLoading: bidsInitialLoading,
    refresh: refreshBids,
    lastUpdatedAt: bidsUpdatedAt,
  } = useGet<RecentBid>('/bids', {
    pageSize: 100,
  });
  const {
    data: vehiclesData,
    error: vehiclesError,
    refreshing: vehiclesRefreshing,
    initialLoading: vehiclesInitialLoading,
    refresh: refreshVehicles,
    lastUpdatedAt: vehiclesUpdatedAt,
  } = useGet<DashboardVehicle>('/vehicles', {
    pageSize: 100,
  });
  const {
    data: purchasesData,
    error: purchasesError,
    refreshing: purchasesRefreshing,
    initialLoading: purchasesInitialLoading,
    refresh: refreshPurchases,
    lastUpdatedAt: purchasesUpdatedAt,
  } = useGet<Purchase>('/purchases', {
    pageSize: 50,
  });
  const {
    data: unreadAlertsData,
    refreshing: alertsRefreshing,
    refresh: refreshUnreadAlerts,
  } = useGet<NotificationItem>('/notifications', {
    pageSize: 1,
    params: { unreadOnly: true },
  });

  const loading = bidsInitialLoading || vehiclesInitialLoading || purchasesInitialLoading;
  const refreshing =
    bidsRefreshing || vehiclesRefreshing || purchasesRefreshing || alertsRefreshing;
  const unreadAlerts = unreadAlertsData?.total ?? 0;
  const dashboardError = bidsError ?? vehiclesError ?? purchasesError;

  useEffect(() => {
    const timer = setInterval(refreshUnreadAlerts, 30000);
    return () => clearInterval(timer);
  }, [refreshUnreadAlerts]);

  const refresh = useCallback(async () => {
    await Promise.all([
      refreshBids(),
      refreshVehicles(),
      refreshPurchases(),
      refreshUnreadAlerts(),
    ]);
  }, [refreshBids, refreshPurchases, refreshUnreadAlerts, refreshVehicles]);

  const refreshLabel = useMemo(() => {
    if (refreshing) {
      return dashboardCopy.refreshWhileLoading;
    }

    const latest = [bidsUpdatedAt, vehiclesUpdatedAt, purchasesUpdatedAt]
      .filter((value): value is number => typeof value === 'number')
      .sort((left, right) => right - left)[0];

    if (!latest) {
      return dashboardCopy.refreshFallback;
    }

    return `Updated ${new Date(latest).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [
    bidsUpdatedAt,
    dashboardCopy.refreshFallback,
    dashboardCopy.refreshWhileLoading,
    purchasesUpdatedAt,
    refreshing,
    vehiclesUpdatedAt,
  ]);

  const summary = useMemo<DashboardSummary>(() => {
    const bids = bidsData?.data ?? [];
    const vehicles = vehiclesData?.data ?? [];
    const purchases = purchasesData?.data ?? [];
    const wonBids = bids.filter((bid) => bid.status === 'won').length;
    const openBids = bids.filter((bid) =>
      ['pending', 'submitted', 'outbid'].includes(bid.status),
    ).length;
    const activeLots = vehicles.filter((vehicle) =>
      ['watching', 'bidding'].includes(vehicle.status),
    ).length;
    const totalSpent = bids
      .filter((bid) => bid.status === 'won')
      .reduce((sum, bid) => sum + Number(bid.amount), 0);

    return {
      totalBids: bidsData?.total ?? bids.length,
      wonBids,
      activeLots,
      openBids,
      totalSpent,
      totalVehicles: vehiclesData?.total ?? vehicles.length,
      wonPurchases: purchasesData?.total ?? purchases.length,
    };
  }, [bidsData, purchasesData, vehiclesData]);

  const attentionBids = useMemo(
    () =>
      (bidsData?.data ?? [])
        .filter((bid) => ['outbid', 'pending', 'submitted'].includes(bid.status))
        .slice(0, 3),
    [bidsData],
  );
  const recommendedVehicles = useMemo(
    () =>
      [...(vehiclesData?.data ?? [])]
        .filter((vehicle) => ['watching', 'bidding', 'won'].includes(vehicle.status))
        .slice(0, 6),
    [vehiclesData],
  );

  const dashboardTiles = useMemo(() => {
    if (isCustomer) {
      return [
        {
          key: 'my-bids',
          label: 'My Bids',
          icon: 'car-sport-outline' as const,
          onPress: () => router.push('/(tabs)/bids'),
        },
        {
          key: 'watchlist',
          label: 'Watchlist',
          icon: 'star-outline' as const,
          onPress: () => router.push('/(tabs)/watchlist'),
        },
        {
          key: 'my-vehicles',
          label: 'My Vehicles',
          icon: 'hammer-outline' as const,
          onPress: () => router.push('/(tabs)/lots'),
        },
        {
          key: 'invoices',
          label: dashboardCopy.purchasesTile,
          icon: 'receipt-outline' as const,
          onPress: () => router.push('/(tabs)/invoices'),
        },
        {
          key: 'alerts',
          label: 'Alerts',
          icon: 'notifications-outline' as const,
          badge: unreadAlerts,
          onPress: () => router.push('/(tabs)/alerts'),
        },
        {
          key: 'profile',
          label: 'Profile',
          icon: 'person-outline' as const,
          onPress: () => router.push('/(tabs)/account'),
        },
      ];
    }

    return [
      {
        key: 'auctions',
        label: dashboardCopy.inventoryTile,
        icon: 'hammer-outline' as const,
        onPress: () => router.push('/(tabs)/lots'),
      },
      ...(canAccessLiveCopart
        ? [
            {
              key: 'live-bidding',
              label: 'Live Auctions',
              icon: 'flash-outline' as const,
              onPress: () => router.push('/(tabs)/live-bidding'),
            },
          ]
        : []),
      {
        key: 'finder',
        label: dashboardCopy.inventorySearchTile,
        icon: 'search-outline' as const,
        onPress: () => router.push('/(tabs)/lots'),
      },
      {
        key: 'watchlist',
        label: 'Watchlist',
        icon: 'star-outline' as const,
        onPress: () => router.push('/(tabs)/watchlist'),
      },
      {
        key: 'alerts',
        label: 'Alerts',
        icon: 'notifications-outline' as const,
        badge: unreadAlerts,
        onPress: () => router.push('/(tabs)/alerts'),
      },
      {
        key: 'my-bids',
        label: 'My Bids',
        icon: 'car-sport-outline' as const,
        onPress: () => router.push('/(tabs)/bids'),
      },
      ...(user?.role === 'admin' || user?.role === 'broker' || user?.role === 'dealer'
        ? [
            {
              key: 'customers',
              label:
                user.role === 'broker' || user.role === 'admin' ? 'Manage Customers' : 'Customers',
              icon: 'people-outline' as const,
              onPress: () => router.push('/(tabs)/customers'),
            },
          ]
        : []),
      {
        key: 'account',
        label: user?.role === 'customer' ? 'Profile' : 'Account',
        icon: 'person-outline' as const,
        onPress: () => router.push('/(tabs)/account'),
      },
    ];
  }, [
    canAccessLiveCopart,
    dashboardCopy.inventorySearchTile,
    dashboardCopy.inventoryTile,
    dashboardCopy.purchasesTile,
    isCustomer,
    router,
    unreadAlerts,
    user?.role,
  ]);

  const handleLogout = useCallback(async () => {
    if (user?.requiresLogoutCode) {
      setLogoutCodeInput('');
      setLogoutCodeError('');
      setLogoutCodeVisible(true);
      return;
    }
    await logout();
    router.replace('/(auth)/login');
  }, [logout, router, user?.requiresLogoutCode]);

  const submitLogoutCode = useCallback(async () => {
    const code = logoutCodeInput.trim();
    if (!code) {
      setLogoutCodeError('Please enter your logout code.');
      return;
    }
    setLogoutCodeLoading(true);
    setLogoutCodeError('');
    try {
      const valid = await verifyLogoutCode(code);
      if (!valid) {
        setLogoutCodeError('Incorrect logout code. Contact your broker.');
        return;
      }
      setLogoutCodeVisible(false);
      await logout();
      router.replace('/(auth)/login');
    } finally {
      setLogoutCodeLoading(false);
    }
  }, [logoutCodeInput, logout, router, verifyLogoutCode]);

  const drawerSections = useMemo(
    () => [
      {
        title: 'My Account',
        items: [
          {
            label: 'Account Settings',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/account');
            },
          },
          {
            label: 'Auction Accounts',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/accounts');
            },
          },
          {
            label: 'Sign Out',
            onPress: () => {
              setMenuVisible(false);
              void handleLogout();
            },
          },
        ],
      },
      {
        title: 'Inventory',
        items: [
          ...(canAccessLiveCopart
            ? [
                {
                  label: 'Live Auctions',
                  onPress: () => {
                    setMenuVisible(false);
                    router.push('/(tabs)/live-bidding');
                  },
                },
              ]
            : []),
          {
            label: dashboardCopy.drawerInventorySearch,
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/lots');
            },
          },
          {
            label: dashboardCopy.drawerRecentInventory,
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/lots');
            },
          },
          {
            label: 'Watchlist',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/watchlist');
            },
          },
          {
            label: 'Alerts',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/alerts');
            },
          },
          {
            label: dashboardCopy.drawerSavedSearches,
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/lots');
            },
          },
        ],
      },
      {
        title: 'Bid Status',
        items: [
          {
            label: 'My Bids',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/bids');
            },
          },
          {
            label: dashboardCopy.drawerWon,
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/invoices');
            },
          },
          {
            label: dashboardCopy.drawerLost,
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/bids');
            },
          },
        ],
      },
      {
        title: 'Payments',
        items: [
          {
            label: 'Payments Due',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/invoices?tab=unpaid');
            },
          },
          {
            label: 'History',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/invoices?tab=history');
            },
          },
          {
            label: 'Deposits & Funds',
            onPress: () => {
              setMenuVisible(false);
              router.push('/(tabs)/invoices?tab=funds');
            },
          },
        ],
      },
      ...(user?.role === 'admin' || user?.role === 'broker' || user?.role === 'dealer'
        ? [
            {
              title: 'Customers',
              items: [
                {
                  label:
                    user.role === 'broker' || user.role === 'admin'
                      ? 'Manage Customers'
                      : 'Customer Directory',
                  onPress: () => {
                    setMenuVisible(false);
                    router.push('/(tabs)/customers');
                  },
                },
              ],
            },
          ]
        : []),
    ],
    [
      canAccessLiveCopart,
      dashboardCopy.drawerInventorySearch,
      dashboardCopy.drawerLost,
      dashboardCopy.drawerRecentInventory,
      dashboardCopy.drawerSavedSearches,
      dashboardCopy.drawerWon,
      handleLogout,
      router,
      user?.role,
    ],
  );

  const openLotsSearch = useCallback(() => {
    const query = searchQuery.trim();

    if (query) {
      router.push(`/(tabs)/lots?search=${encodeURIComponent(query)}`);
      return;
    }

    router.push('/(tabs)/lots');
  }, [router, searchQuery]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={Colors.highlightSoft}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <MobileHeader
        eyebrow={
          isCustomer
            ? 'Customer workspace'
            : user?.role === 'dealer'
              ? 'Dealer workspace'
              : 'Broker workspace'
        }
        title="Dashboard"
        subtitle={
          user?.role === 'customer'
            ? 'Your workspace overview and quick actions.'
            : 'Workspace overview and quick actions.'
        }
        statusText={refreshLabel}
      />
      <Modal
        visible={logoutCodeVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLogoutCodeVisible(false)}
      >
        <View style={styles.logoutCodeOverlay}>
          <View style={styles.logoutCodePanel}>
            <Text style={styles.logoutCodeTitle}>Logout Code Required</Text>
            <Text style={styles.logoutCodeSubtitle}>
              Your account requires a security code before signing out. Check with your broker if
              you don't have the code.
            </Text>
            <TextInput
              style={styles.logoutCodeInput}
              value={logoutCodeInput}
              onChangeText={setLogoutCodeInput}
              placeholder="Enter logout code"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            {logoutCodeError ? <Text style={styles.logoutCodeError}>{logoutCodeError}</Text> : null}
            <View style={styles.logoutCodeActions}>
              <TouchableOpacity
                style={styles.logoutCodeCancel}
                onPress={() => setLogoutCodeVisible(false)}
              >
                <Text style={styles.logoutCodeCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.logoutCodeConfirm,
                  (logoutCodeLoading || !logoutCodeInput.trim()) &&
                    styles.logoutCodeConfirmDisabled,
                ]}
                onPress={submitLogoutCode}
                disabled={logoutCodeLoading || !logoutCodeInput.trim()}
              >
                {logoutCodeLoading ? (
                  <ActivityIndicator size="small" color={Colors.textInverse} />
                ) : (
                  <Text style={styles.logoutCodeConfirmText}>Sign Out</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <View style={styles.drawerOverlay}>
          <TouchableOpacity
            style={styles.drawerBackdrop}
            activeOpacity={1}
            onPress={() => setMenuVisible(false)}
          />
          <View style={styles.drawerPanel}>
            <View style={styles.drawerTopRow}>
              <View style={styles.drawerSelectPill}>
                <Text style={styles.drawerSelectText}>USA</Text>
                <Ionicons name="chevron-down" size={16} color={Colors.white} />
              </View>
              <View style={styles.drawerSelectPill}>
                <Text style={styles.drawerSelectText}>English</Text>
                <Ionicons name="chevron-down" size={16} color={Colors.white} />
              </View>
              <TouchableOpacity
                style={styles.drawerCloseButton}
                onPress={() => setMenuVisible(false)}
              >
                <Ionicons name="menu-outline" size={22} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
            {drawerSections.map((section) => (
              <View key={section.title} style={styles.drawerSection}>
                <Text style={styles.drawerSectionTitle}>{section.title}</Text>
                <View style={styles.drawerDivider} />
                {section.items.map((item) => (
                  <TouchableOpacity
                    key={item.label}
                    style={styles.drawerItem}
                    onPress={item.onPress}
                  >
                    <Text style={styles.drawerItemText}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ))}
          </View>
        </View>
      </Modal>

      <View style={styles.topRow}>
        <TouchableOpacity style={styles.topIconButton} onPress={() => setMenuVisible(true)}>
          <Ionicons name="menu-outline" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>

        <View style={styles.searchShell}>
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={openLotsSearch}
            returnKeyType="search"
            placeholder="Make, Model, VIN or Keyword"
            placeholderTextColor={Colors.textSecondary}
          />
          <TouchableOpacity style={styles.avatarButton} onPress={openLotsSearch}>
            <Ionicons
              name={searchQuery.trim() ? 'search-outline' : 'person-outline'}
              size={22}
              color={Colors.textPrimary}
            />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.topIconButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabRow}>
        <TouchableOpacity style={styles.tabButton} onPress={() => setActiveTab('dashboard')}>
          <Text style={[styles.tabLabel, activeTab === 'dashboard' && styles.tabLabelActive]}>
            Dashboard
          </Text>
          {activeTab === 'dashboard' ? <View style={styles.tabIndicator} /> : null}
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabButton} onPress={() => setActiveTab('recommended')}>
          <Text style={[styles.tabLabel, activeTab === 'recommended' && styles.tabLabelActiveAlt]}>
            Recommended
          </Text>
          {activeTab === 'recommended' ? <View style={styles.tabIndicator} /> : null}
        </TouchableOpacity>
      </View>

      {loading ? (
        <DashboardSkeleton />
      ) : activeTab === 'dashboard' ? (
        <View style={styles.dashboardGrid}>
          {dashboardTiles.map((tile, index) => (
            <DashboardTile
              key={tile.key}
              icon={tile.icon}
              label={tile.label}
              onPress={tile.onPress}
              badge={tile.badge}
              centered={index === dashboardTiles.length - 1 && dashboardTiles.length % 2 !== 0}
            />
          ))}
        </View>
      ) : (
        <View style={styles.recommendedWrap}>
          <View style={styles.recommendedHeaderCard}>
            <Text style={styles.recommendedEyebrow}>Control center</Text>
            <Text style={styles.recommendedTitle}>{user?.name ?? user?.email ?? 'User'}</Text>
            <Text style={styles.recommendedMeta}>{refreshLabel}</Text>
          </View>

          <View style={styles.recommendedStatsRow}>
            <MiniMetric label="Open bids" value={String(summary.openBids)} />
            <MiniMetric label="Watchlist" value={String(summary.activeLots)} />
            <MiniMetric label="Alerts" value={String(unreadAlerts)} />
          </View>

          {recommendedVehicles.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="car-outline" size={18} color={Colors.textSecondary} />
              <Text style={styles.emptyCardText}>{dashboardCopy.recommendedEmpty}</Text>
            </View>
          ) : (
            recommendedVehicles.map((vehicle) => (
              <TouchableOpacity
                key={vehicle.id}
                style={styles.recommendedCard}
                onPress={() => router.push(`/lot/${vehicle.id}`)}
              >
                <ProgressiveImage
                  uri={vehicle.imageUrl}
                  style={styles.recommendedImageWrap}
                  imageStyle={styles.recommendedImage}
                  placeholderLabel="No photo"
                />
                <View style={styles.recommendedCopy}>
                  <View style={styles.recommendedTopRow}>
                    <Text style={styles.recommendedLot}>Lot {vehicle.lotNumber}</Text>
                    <Text style={styles.recommendedStatus}>
                      {formatStatusLabel(vehicle.status)}
                    </Text>
                  </View>
                  <Text style={styles.recommendedVehicleName} numberOfLines={1}>
                    {vehicleName(vehicle) || 'Unknown vehicle'}
                  </Text>
                  <Text style={styles.recommendedVehicleMeta} numberOfLines={1}>
                    {cleanSaleTitle(vehicle.saleTitle) ?? vehicle.location ?? 'Auction lane'}
                  </Text>
                  <View style={styles.recommendedFooter}>
                    <Text style={styles.recommendedFooterText}>
                      {relativeAuctionLabel(vehicle.auctionDate)}
                    </Text>
                    <Text style={styles.recommendedFooterValue}>
                      {vehicle.estimatedValue != null ? formatMoney(vehicle.estimatedValue) : '--'}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Needs Attention</Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/bids')}>
                <Text style={styles.seeAll}>Open bids</Text>
              </TouchableOpacity>
            </View>
            {attentionBids.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkmark-circle-outline" size={18} color={Colors.success} />
                <Text style={styles.emptyCardText}>No bid actions waiting right now.</Text>
              </View>
            ) : (
              attentionBids.map((bid) => (
                <TouchableOpacity
                  key={bid.id}
                  style={styles.attentionCard}
                  onPress={() => router.push(`/bids/${bid.id}` as never)}
                >
                  <View style={styles.attentionCopy}>
                    <Text style={styles.attentionStatus}>{bid.status.toUpperCase()}</Text>
                    <Text style={styles.attentionTitle} numberOfLines={1}>
                      {bid.vehicle?.lotNumber ? `Lot ${bid.vehicle.lotNumber}` : 'Tracked lot'}
                      {vehicleName(bid.vehicle) ? ` - ${vehicleName(bid.vehicle)}` : ''}
                    </Text>
                    <Text style={styles.attentionMeta}>
                      {formatMoney(Number(bid.amount))}
                      {bid.customer?.name ? ` - ${bid.customer.name}` : ''}
                    </Text>
                    {bid.submittedBy?.name && !isCustomer ? (
                      <Text style={styles.attentionMetaSecondary} numberOfLines={1}>
                        Submitted by {bid.submittedBy.name}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      )}

      {dashboardError ? (
        <View style={styles.inlineErrorCard}>
          <Ionicons name="cloud-offline-outline" size={16} color={Colors.warning} />
          <Text style={styles.inlineErrorText}>{dashboardError}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function DashboardTile({
  icon,
  label,
  badge,
  onPress,
  centered,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  badge?: number;
  onPress: () => void;
  centered?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[tileStyles.tile, centered && tileStyles.tileCentered]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {badge ? (
        <View style={tileStyles.badge}>
          <Text style={tileStyles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
      <View style={tileStyles.iconRing}>
        <Ionicons name={icon} size={36} color={Colors.highlightSoft} />
      </View>
      <Text style={tileStyles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={metricStyles.card}>
      <Text style={metricStyles.label}>{label}</Text>
      <Text style={metricStyles.value}>{value}</Text>
    </View>
  );
}

const tileStyles = StyleSheet.create({
  tile: {
    width: '47.5%',
    minHeight: 152,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    paddingVertical: 22,
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.md,
  },
  tileCentered: {
    width: '47.5%',
    alignSelf: 'center',
  },
  iconRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.highlightSoftLight,
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.highlightSoft,
  },
  badgeText: {
    color: Colors.textInverse,
    fontSize: 10,
    fontWeight: '700',
  },
  label: {
    ...Typography.h5,
    color: Colors.slate,
    textAlign: 'center',
  },
});

const metricStyles = StyleSheet.create({
  card: {
    flex: 1,
    minHeight: 76,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    ...Shadows.sm,
  },
  label: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  value: {
    ...Typography.h3,
    fontSize: 22,
    color: Colors.slate,
  },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingHorizontal: 0,
    paddingTop: 12,
    paddingBottom: 110,
    gap: 20,
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: Colors.overlay,
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerPanel: {
    width: '80%',
    backgroundColor: Colors.card,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 30,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: -6, height: 0 },
    elevation: 8,
  },
  drawerTopRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginBottom: 18,
  },
  drawerSelectPill: {
    flex: 1,
    minHeight: 50,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  drawerSelectText: {
    color: Colors.slate,
    fontSize: 14,
    fontWeight: '700',
  },
  drawerCloseButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerSection: {
    marginBottom: 18,
  },
  drawerSectionTitle: {
    ...Typography.h5,
    color: Colors.slate,
    marginBottom: 6,
  },
  drawerDivider: {
    height: 1,
    width: '100%',
    borderRadius: 1,
    backgroundColor: Colors.border,
    marginBottom: 10,
  },
  drawerItem: {
    paddingVertical: 10,
  },
  drawerItemText: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: Spacing.screenPadding,
  },
  topIconButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.sm,
  },
  searchShell: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    backgroundColor: Colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 8,
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    color: Colors.slate,
    fontSize: 15,
    fontWeight: '500',
  },
  avatarButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginHorizontal: 16,
    padding: 4,
    backgroundColor: Colors.cardAlt,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 8,
  },
  tabLabel: {
    ...Typography.label,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  tabLabelActive: {
    color: Colors.slate,
  },
  tabLabelActiveAlt: {
    color: Colors.slate,
  },
  tabIndicator: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    zIndex: -1,
  },
  dashboardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  recommendedWrap: {
    gap: 14,
    paddingHorizontal: 16,
  },
  recommendedHeaderCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  recommendedEyebrow: {
    fontSize: 11,
    color: Colors.highlightSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  recommendedTitle: {
    fontSize: 20,
    color: Colors.slate,
    fontWeight: '700',
  },
  recommendedMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  recommendedStatsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  inlineErrorCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusSm,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
  },
  inlineErrorText: {
    flex: 1,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  seeAll: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  recommendedCard: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.sm,
  },
  emptyCard: {
    backgroundColor: Colors.card,
    borderRadius: 4,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyCardText: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  attentionCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    ...Shadows.sm,
  },
  attentionCopy: {
    flex: 1,
    gap: 4,
  },
  attentionStatus: {
    fontSize: 10,
    color: Colors.warning,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  attentionTitle: {
    ...Typography.h5,
    color: Colors.slate,
  },
  attentionMeta: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  attentionMetaSecondary: {
    ...Typography.labelSm,
    color: Colors.textMuted,
    marginTop: 2,
  },
  recommendedImageWrap: {
    width: 112,
    height: 112,
  },
  recommendedImage: {
    backgroundColor: Colors.inputBg,
  },
  recommendedCopy: {
    flex: 1,
    padding: 12,
    gap: 4,
  },
  recommendedTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  recommendedLot: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  recommendedStatus: {
    fontSize: 10,
    color: Colors.highlightSoft,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  recommendedVehicleName: {
    ...Typography.h5,
    color: Colors.slate,
  },
  recommendedVehicleMeta: {
    fontSize: 11,
    color: Colors.textSecondary,
    lineHeight: 15,
  },
  recommendedFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 'auto',
  },
  recommendedFooterText: {
    fontSize: 10,
    color: Colors.textMuted,
  },
  recommendedFooterValue: {
    ...Typography.label,
    color: Colors.highlightSoft,
  },
  logoutCodeOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logoutCodePanel: {
    width: '100%',
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusLg,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 14,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  logoutCodeTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  logoutCodeSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  logoutCodeInput: {
    height: Spacing.inputH,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.inputBg,
    paddingHorizontal: 14,
    fontSize: 15,
    color: Colors.slate,
  },
  logoutCodeError: {
    fontSize: 13,
    color: Colors.danger,
    fontWeight: '500',
  },
  logoutCodeActions: {
    flexDirection: 'row',
    gap: 12,
  },
  logoutCodeCancel: {
    flex: 1,
    height: Spacing.btnH,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
  },
  logoutCodeCancelText: {
    color: Colors.textSecondary,
    fontWeight: '600',
    fontSize: 15,
  },
  logoutCodeConfirm: {
    flex: 1,
    height: Spacing.btnH,
    borderRadius: Spacing.cardRadiusSm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.danger,
  },
  logoutCodeConfirmDisabled: {
    opacity: 0.6,
  },
  logoutCodeConfirmText: {
    color: Colors.textInverse,
    fontWeight: '700',
    fontSize: 15,
  },
});
