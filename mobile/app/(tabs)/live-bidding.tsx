import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import MobileHeader from '@/components/MobileHeader';
import EmptyState from '@/components/EmptyState';
import StatusBadge from '@/components/StatusBadge';
import { ScreenLoadingState } from '@/components/LoadingState';
import {
  CopartBidAttempt,
  CopartBidAttemptControls,
  CopartConfirmedBid,
  CopartWebView,
  CopartWebViewRef,
} from '@/components/auction/CopartWebView';
import {
  buildCopartAuctionDashboardUrl,
  buildCopartLotUrl,
  normalizeCopartTargetUrl,
} from '@/lib/copart-url';
import { useGetOne, useMutation } from '@/hooks/useApi';
import { useCopartWebSocket } from '@/hooks/useCopartWebSocket';
import { useCopartWebviewSession } from '@/hooks/useCopartWebviewSession';
import { post } from '@/lib/api';
import { canAccessRealtimeCopartAuctions, getDefaultMobileRouteForRole } from '@/lib/role-access';
import { useSocketEvent } from '@/lib/socket';
import { useAuthStore } from '@/store/auth-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '@/constants/colors';
import Shadows from '@/constants/shadows';
import Spacing from '@/constants/spacing';
import Typography from '@/constants/typography';

type DashboardCounter = {
  label: string;
  value: string;
  url: string | null;
};

type BidDiagnosticEntry = {
  step: string;
  status: 'info' | 'success' | 'error';
  message: string;
  at: string;
};

type BidExecutionAudit = {
  lotNumber: string;
  vehicleId: string;
  amount: number;
  accepted: boolean;
  message: string;
  checkedAt: string;
  currentUrl: string;
  liveBidStatus: string | null;
  liveCurrentBid: number | null;
  liveMaxBid: number | null;
  diagnostics: BidDiagnosticEntry[];
};

type LiveLaneRow = {
  lotNumber: string;
  vehicleId: string | null;
  label: string;
  location: string | null;
  auctionDate: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  viewListUrl: string | null;
  currentBid: number | null;
  myMaxBid: number | null;
  invoiceAmount: number | null;
  bidStatus: string | null;
  paymentStatus: string | null;
  status: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  titleCode: string | null;
  saleTitle: string | null;
  sellerName: string | null;
  sellerHighlights: string[];
  estimatedValue: number | null;
  localStatus: string | null;
  latestTrackedBid: number | null;
  yardNumber: string | null;
  laneName: string | null;
};

type LiveLane = {
  key: string;
  label: string;
  rowCount: number;
  emptyMessage: string | null;
  rows: LiveLaneRow[];
};

type CopartLiveFeed = {
  accountId: string;
  dealerId: string;
  lastRunStatus: string | null;
  checkedAt: string | null;
  loginMode: 'cached' | 'fresh' | null;
  extractedData: string | null;
  dashboardCounters: DashboardCounter[];
  lastBidExecution: BidExecutionAudit | null;
  liveNowRows: LiveLaneRow[];
  lanes: LiveLane[];
};

type RemoteBidResponse = {
  accountId: string;
  vehicleId: string;
  lotNumber: string;
  amount: number;
  remoteAccepted: boolean;
  message: string;
  diagnostics: BidDiagnosticEntry[];
};

type FinalizedBidResponse = RemoteBidResponse;

type CopartMobileBidValidationResult = {
  accountId: string;
  vehicleId: string | null;
  lotNumber: string;
  amount: number;
  allowed: boolean;
  message: string;
  maxAllowedAmount: number | null;
  remainingDailyBids: number | null;
};

type AuctionSyncPayload = {
  accountId: string;
  platform: string;
};

type CopartBidResultPayload = {
  accountId: string;
};

const laneOrder = ['todays-auctions', 'my-bids', 'lots-won'];

const formatMoney = (value: number | null) => {
  if (value == null) {
    return null;
  }

  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
};

const formatMillisecondsRemaining = (value: number) => {
  if (!value || value <= 0) {
    return '00:00';
  }

  const totalSeconds = Math.floor(value / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');

  return `${minutes}:${seconds}`;
};

const formatStatus = (value?: string | null) =>
  value ? value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()) : 'Pending';

const formatAuctionTime = (value?: string | null) => {
  if (!value) {
    return 'TBD';
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return 'TBD';
  }

  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  const seconds = String(parsed.getSeconds()).padStart(2, '0');

  return `${hours}:${minutes}:${seconds}`;
};

const buildAuctionDetailLines = (row: LiveLaneRow) => {
  const candidates = [
    row.saleTitle,
    row.location,
    row.laneName,
    row.label,
    `Lot #${row.lotNumber}`,
  ];

  const lines: string[] = [];

  for (const candidate of candidates) {
    const normalized = candidate?.replace(/\s+/g, ' ').trim().toUpperCase();

    if (normalized && !lines.includes(normalized)) {
      lines.push(normalized);
    }
  }

  return lines.slice(0, 3);
};

const formatRowActivity = (row: LiveLaneRow) => {
  const raw = row.localStatus ?? row.status ?? row.bidStatus ?? row.paymentStatus;

  if (!raw) {
    return 'In Progress';
  }

  const formatted = formatStatus(raw);

  return formatted === 'Active' ? 'In Progress' : formatted;
};

const getRowValue = (row: LiveLaneRow) =>
  formatMoney(row.currentBid ?? row.latestTrackedBid ?? row.estimatedValue ?? row.invoiceAmount);

const buildLaneRowKey = (scope: string, row: LiveLaneRow, index: number) => {
  const identity = row.vehicleId ?? row.sourceUrl ?? row.viewListUrl;

  if (identity) {
    return `${scope}-${identity}`;
  }

  return `${scope}-${row.lotNumber}-${row.label}-${row.auctionDate ?? 'pending'}-${index}`;
};

export default function LiveBiddingScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const liveAuctionWebViewRef = useRef<CopartWebViewRef>(null);
  const user = useAuthStore((state) => state.user);
  const canAccessLiveCopart = canAccessRealtimeCopartAuctions(user?.role);
  const canPlaceBid = user?.role === 'admin' || user?.role === 'broker';
  const { auctionState, handleWebSocketReceive, resetAuctionState } = useCopartWebSocket();

  const { data, refreshing, initialLoading, error, refresh, lastUpdatedAt } =
    useGetOne<CopartLiveFeed>('/auction-accounts/copart-live');
  const placeBid = useMutation<
    RemoteBidResponse,
    { accountId: string; vehicleId: string; lotNumber: string; amount: number }
  >('post', '/auction-accounts/copart-live/bids');

  const [activeLaneKey, setActiveLaneKey] = useState<string>('todays-auctions');
  const [bidModalVisible, setBidModalVisible] = useState(false);
  const [diagnosticsModalVisible, setDiagnosticsModalVisible] = useState(false);
  const [selectedRow, setSelectedRow] = useState<LiveLaneRow | null>(null);
  const [bidAmount, setBidAmount] = useState('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [auctionModalVisible, setAuctionModalVisible] = useState(false);
  const [selectedAuctionRow, setSelectedAuctionRow] = useState<LiveLaneRow | null>(null);
  const finalizedSecureBidsRef = useRef(new Set<string>());

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const intervalId = setInterval(() => void refresh(), 60_000);

      return () => clearInterval(intervalId);
    }, [refresh]),
  );

  const liveBiddingSocketOptions = useMemo(
    () => ({
      namespace: '/live-bidding',
      joinRoom: { eventName: 'joinDealer', payload: data?.dealerId },
    }),
    [data?.dealerId],
  );

  useSocketEvent<AuctionSyncPayload>(
    'auctionSyncComplete',
    (event) => {
      if (event.accountId === data?.accountId && event.platform === 'copart') {
        void refresh();
      }
    },
    liveBiddingSocketOptions,
  );

  useSocketEvent<CopartBidResultPayload>(
    'copartBidResult',
    (event) => {
      if (event.accountId === data?.accountId) {
        void refresh();
      }
    },
    liveBiddingSocketOptions,
  );

  const selectedAuctionTargetUrl = useMemo(() => {
    if (
      !selectedAuctionRow?.lotNumber &&
      !selectedAuctionRow?.sourceUrl &&
      !(selectedAuctionRow?.yardNumber && selectedAuctionRow?.laneName)
    ) {
      return undefined;
    }

    return normalizeCopartTargetUrl(
      selectedAuctionRow.sourceUrl ??
        (selectedAuctionRow.yardNumber && selectedAuctionRow.laneName
          ? buildCopartAuctionDashboardUrl(
              selectedAuctionRow.yardNumber,
              selectedAuctionRow.laneName,
            )
          : selectedAuctionRow.lotNumber
            ? buildCopartLotUrl(selectedAuctionRow.lotNumber)
            : undefined),
      selectedAuctionRow.lotNumber || undefined,
      {
        preferG2Auction: true,
        yardNumber: selectedAuctionRow.yardNumber,
        laneName: selectedAuctionRow.laneName,
      },
    );
  }, [selectedAuctionRow]);

  const {
    sessionData: secureAuctionSession,
    loading: secureAuctionLoading,
    error: secureAuctionError,
    reload: reloadSecureAuction,
    recoverExpiredProxySession,
    handleCopartAdapterReady,
    handleAutoJoinDone,
  } = useCopartWebviewSession({
    accountId: data?.accountId,
    vehicleId: selectedAuctionRow?.vehicleId ?? undefined,
    lotNumber: selectedAuctionRow?.lotNumber || undefined,
    targetUrl: selectedAuctionTargetUrl,
    yardNumber: selectedAuctionRow?.yardNumber ?? undefined,
    lane: selectedAuctionRow?.laneName ?? undefined,
    enabled: Boolean(auctionModalVisible && data?.accountId && selectedAuctionTargetUrl),
    webViewRef: liveAuctionWebViewRef,
  });

  const lanes = useMemo(
    () =>
      [...(data?.lanes ?? [])].sort(
        (left, right) => laneOrder.indexOf(left.key) - laneOrder.indexOf(right.key),
      ),
    [data?.lanes],
  );

  useEffect(() => {
    if (lanes.length === 0) {
      return;
    }

    if (!lanes.some((lane) => lane.key === activeLaneKey)) {
      const todaysLane = lanes.find(
        (lane) => lane.key === 'todays-auctions' && lane.rows.length > 0,
      );
      const firstPopulatedLane = lanes.find((lane) => lane.rows.length > 0);
      const nextLaneKey = todaysLane?.key ?? firstPopulatedLane?.key ?? lanes[0].key;
      setActiveLaneKey(nextLaneKey);
    }
  }, [activeLaneKey, lanes]);

  const activeLane = useMemo(() => {
    if (lanes.length === 0) {
      return null;
    }

    return lanes.find((lane) => lane.key === activeLaneKey) ?? lanes[0];
  }, [activeLaneKey, lanes]);

  const totalLiveLots = useMemo(() => lanes.reduce((sum, lane) => sum + lane.rowCount, 0), [lanes]);

  const activeRows = useMemo(() => {
    const rows = [...(activeLane?.rows ?? [])];

    rows.sort((left, right) => {
      const leftTime = left.auctionDate
        ? new Date(left.auctionDate).getTime()
        : Number.POSITIVE_INFINITY;
      const rightTime = right.auctionDate
        ? new Date(right.auctionDate).getTime()
        : Number.POSITIVE_INFINITY;

      if (leftTime !== rightTime) {
        return sortDirection === 'asc' ? leftTime - rightTime : rightTime - leftTime;
      }

      return left.label.localeCompare(right.label);
    });

    return rows;
  }, [activeLane?.rows, sortDirection]);

  const statusText = useMemo(() => {
    if (refreshing) {
      return 'Refreshing Copart live lane…';
    }

    if (data?.checkedAt) {
      return `Synced ${new Date(data.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${data.loginMode === 'cached' ? 'cached session' : 'fresh session'}`;
    }

    if (lastUpdatedAt) {
      return `Updated ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    }

    return 'Copart live lane';
  }, [data?.checkedAt, data?.loginMode, lastUpdatedAt, refreshing]);

  const calendarLaunchParams = useLocalSearchParams<{
    joinYard?: string;
    joinLane?: string;
    joinName?: string;
    joinUrl?: string;
  }>();
  const lastCalendarJoinKeyRef = useRef<string>('');

  const openSecureAuction = useCallback(
    (row?: LiveLaneRow | null) => {
      if (!row?.lotNumber && !row?.sourceUrl && !(row?.yardNumber && row?.laneName)) {
        Alert.alert('Unavailable', 'This Copart lane does not have an auction reference yet.');
        return;
      }

      if (!data?.accountId) {
        Alert.alert(
          'Sync required',
          'The secure auction session is not ready yet. Refresh the live lane and try again.',
        );
        return;
      }

      resetAuctionState();
      setSelectedAuctionRow(row);
      setAuctionModalVisible(true);
    },
    [data?.accountId, resetAuctionState],
  );

  useEffect(() => {
    const yard = calendarLaunchParams.joinYard?.trim() || '';
    const lane = calendarLaunchParams.joinLane?.trim() || '';
    const sourceUrl = calendarLaunchParams.joinUrl?.trim() || '';

    if (!data?.accountId || (!sourceUrl && !(yard && lane))) {
      return;
    }

    const joinKey = `${yard}:${lane}:${sourceUrl}`;
    if (lastCalendarJoinKeyRef.current === joinKey) {
      return;
    }
    lastCalendarJoinKeyRef.current = joinKey;

    const label =
      calendarLaunchParams.joinName?.trim() ||
      [yard ? `Yard ${yard}` : '', lane ? `Lane ${lane}` : ''].filter(Boolean).join(' · ') ||
      'Live Copart Auction';

    openSecureAuction({
      lotNumber: '',
      vehicleId: null,
      label,
      location: null,
      auctionDate: null,
      imageUrl: null,
      sourceUrl: sourceUrl || null,
      viewListUrl: null,
      currentBid: null,
      myMaxBid: null,
      invoiceAmount: null,
      bidStatus: null,
      paymentStatus: null,
      status: null,
      year: null,
      make: null,
      model: null,
      damage: null,
      titleCode: null,
      saleTitle: label,
      sellerName: null,
      sellerHighlights: [],
      estimatedValue: null,
      localStatus: null,
      latestTrackedBid: null,
      yardNumber: yard || null,
      laneName: lane || null,
    });
  }, [
    calendarLaunchParams.joinLane,
    calendarLaunchParams.joinName,
    calendarLaunchParams.joinUrl,
    calendarLaunchParams.joinYard,
    data?.accountId,
    openSecureAuction,
  ]);

  const closeSecureAuction = useCallback(() => {
    setAuctionModalVisible(false);
    setSelectedAuctionRow(null);
    resetAuctionState();
  }, [resetAuctionState]);

  const handleJoinAuction = useCallback(
    async (_auctionId: string, _lane: string, continueJoin: () => void) => {
      if (!data?.accountId) {
        Alert.alert(
          'Join blocked',
          'The selected Copart lane is missing the context needed to validate the join.',
        );
        return;
      }

      try {
        const validation = await post<
          CopartMobileBidValidationResult,
          {
            accountId: string;
            vehicleId?: string;
            lotNumber: string;
            amount: number;
            targetUrl?: string;
          }
        >('/auction-accounts/copart-live/bid-check', {
          accountId: data.accountId,
          ...(selectedAuctionRow?.vehicleId ? { vehicleId: selectedAuctionRow.vehicleId } : {}),
          lotNumber: selectedAuctionRow?.lotNumber || auctionState.currentLot || '000000',
          amount: 0,
          targetUrl: secureAuctionSession?.targetUrl || selectedAuctionTargetUrl,
        });

        if (!validation.allowed) {
          Alert.alert('Join blocked', validation.message);
          return;
        }

        continueJoin();
      } catch (joinError: any) {
        Alert.alert(
          'Join blocked',
          joinError?.message ?? 'Unable to validate the Copart join request right now.',
        );
      }
    },
    [
      auctionState.currentLot,
      data?.accountId,
      secureAuctionSession?.targetUrl,
      selectedAuctionRow,
      selectedAuctionTargetUrl,
    ],
  );

  const handleSecureBidAttempt = useCallback(
    async (attempt: CopartBidAttempt, controls: CopartBidAttemptControls) => {
      if (!data?.accountId) {
        controls.cancelBid();
        Alert.alert(
          'Bid blocked',
          'The secure lane is missing account context for bid validation.',
        );
        return;
      }

      try {
        const validation = await post<
          CopartMobileBidValidationResult,
          {
            accountId: string;
            vehicleId?: string;
            lotNumber: string;
            amount: number;
            targetUrl?: string;
          }
        >('/auction-accounts/copart-live/bid-check', {
          accountId: data.accountId,
          ...(attempt.vehicleId || selectedAuctionRow?.vehicleId
            ? { vehicleId: attempt.vehicleId || selectedAuctionRow?.vehicleId || undefined }
            : {}),
          lotNumber: attempt.lotNumber || selectedAuctionRow?.lotNumber || '',
          amount: attempt.amount,
          targetUrl:
            attempt.currentUrl || secureAuctionSession?.targetUrl || selectedAuctionTargetUrl,
        });

        if (!validation.allowed) {
          controls.cancelBid();
          Alert.alert('Bid blocked', validation.message);
          return;
        }

        Alert.alert(
          'Confirm Bid',
          `Place ${formatMoney(attempt.amount) ?? '$0'} on lot ${attempt.lotNumber}?`,
          [
            {
              text: 'Cancel',
              style: 'cancel',
              onPress: () => {
                controls.cancelBid();
              },
            },
            {
              text: 'Place Bid',
              onPress: () => {
                const continued = controls.continueBid();

                if (!continued) {
                  Alert.alert(
                    'Session mismatch',
                    'The secure Copart bid button is no longer available. Refresh the lane and try again.',
                  );
                }
              },
            },
          ],
        );
      } catch (bidError: any) {
        controls.cancelBid();
        Alert.alert(
          'Bid blocked',
          bidError?.message ?? 'Unable to validate this secure Copart bid right now.',
        );
      }
    },
    [
      data?.accountId,
      secureAuctionSession?.targetUrl,
      selectedAuctionRow?.lotNumber,
      selectedAuctionRow?.vehicleId,
      selectedAuctionTargetUrl,
    ],
  );

  const handleSecureBidConfirmed = useCallback(
    async (bid: CopartConfirmedBid) => {
      if (!data?.accountId) {
        return;
      }

      const key = `${data.accountId}:${bid.vehicleId ?? selectedAuctionRow?.vehicleId ?? ''}:${bid.lotNumber}:${bid.amount}`;

      if (finalizedSecureBidsRef.current.has(key)) {
        return;
      }

      finalizedSecureBidsRef.current.add(key);

      try {
        const result = await post<
          FinalizedBidResponse,
          {
            accountId: string;
            vehicleId?: string;
            lotNumber: string;
            amount: number;
            targetUrl?: string;
          }
        >('/auction-accounts/copart-live/bid-success', {
          accountId: data.accountId,
          ...(bid.vehicleId || selectedAuctionRow?.vehicleId
            ? { vehicleId: bid.vehicleId || selectedAuctionRow?.vehicleId || undefined }
            : {}),
          lotNumber: bid.lotNumber,
          amount: bid.amount,
          targetUrl: bid.currentUrl || secureAuctionSession?.targetUrl || selectedAuctionTargetUrl,
        });

        await refresh();
        Alert.alert('Bid recorded', result.message);
      } catch (error: any) {
        finalizedSecureBidsRef.current.delete(key);
        Alert.alert(
          'Bid reconciliation failed',
          error?.message ??
            'Copart accepted the bid, but the workspace could not record it yet. Refresh the live lane and review diagnostics.',
        );
      }
    },
    [
      data?.accountId,
      refresh,
      secureAuctionSession?.targetUrl,
      selectedAuctionRow?.vehicleId,
      selectedAuctionTargetUrl,
    ],
  );

  const openBidModal = useCallback((row: LiveLaneRow) => {
    if (!row.vehicleId) {
      Alert.alert(
        'Sync required',
        'This lot has not been linked to a local vehicle record yet, so in-app bidding is not available.',
      );
      return;
    }

    const seed = row.myMaxBid ?? row.currentBid ?? row.latestTrackedBid ?? 0;
    const nextBid = seed > 0 ? Math.round((seed + 100) / 25) * 25 : 500;

    setSelectedRow(row);
    setBidAmount(String(nextBid));
    setBidModalVisible(true);
  }, []);

  const submitBid = useCallback(async () => {
    if (!selectedRow?.vehicleId || !data?.accountId) {
      return;
    }

    const parsedAmount = Number.parseFloat(bidAmount.replace(/[^0-9.]/g, ''));

    if (!parsedAmount || parsedAmount <= 0) {
      Alert.alert('Invalid amount', 'Enter a valid bid amount to continue.');
      return;
    }

    try {
      await placeBid.mutate({
        accountId: data.accountId,
        vehicleId: selectedRow.vehicleId,
        lotNumber: selectedRow.lotNumber,
        amount: parsedAmount,
      });

      setBidModalVisible(false);
      setSelectedRow(null);
      setBidAmount('');
      await refresh();
      Alert.alert(
        'Bid submitted',
        `Copart accepted your bid of ${formatMoney(parsedAmount)} and refreshed the live lane.`,
      );
    } catch (submitError: any) {
      Alert.alert(
        'Bid failed',
        submitError?.message ?? 'The bid could not be submitted right now.',
      );
    }
  }, [bidAmount, data, placeBid, refresh, selectedRow]);

  if (user?.role && !canAccessLiveCopart) {
    return <Redirect href={getDefaultMobileRouteForRole(user.role)} />;
  }

  if (initialLoading) {
    return (
      <View style={styles.centered}>
        <ScreenLoadingState label="Loading Copart live lane…" />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Live Auctions"
          subtitle="Brokers and dealers can join live Copart auctions, open the lane instantly, and work the sale from one secure mobile desk."
          statusText={statusText}
        />
        <EmptyState
          icon="radio-outline"
          message="Live Copart feed unavailable"
          subtitle={
            error ?? 'Connect and sync a Copart account to view the live bidding lane here.'
          }
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.auctionsScreen}
      contentContainerStyle={styles.auctionsContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          tintColor={Colors.highlightSoft}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <View style={{ paddingTop: insets.top }}>
        <MobileHeader
          eyebrow="Copart lane"
          title="Live Auctions"
          subtitle="Live lanes, sale times, and quick-entry actions in one mobile desk."
          statusText={`${statusText} · ${totalLiveLots} live lots`}
          aside={
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityLabel="Open auction calendar"
                style={styles.headerButton}
                onPress={() =>
                  router.push(
                    `/auction-calendar?accountId=${encodeURIComponent(data.accountId)}` as never,
                  )
                }
              >
                <Ionicons name="calendar-outline" size={18} color={Colors.highlightSoft} />
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityLabel="Open lots"
                style={styles.headerButton}
                onPress={() => router.push('/(tabs)/lots')}
              >
                <Ionicons name="car-outline" size={18} color={Colors.highlightSoft} />
              </TouchableOpacity>
            </View>
          }
        />
      </View>

      <View style={styles.segmentShell}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentTabs}
        >
          {lanes.map((lane) => {
            const active = activeLane?.key === lane.key;

            return (
              <TouchableOpacity
                key={lane.key}
                style={styles.segmentTab}
                onPress={() => setActiveLaneKey(lane.key)}
              >
                <Text style={[styles.segmentTabCount, active && styles.segmentTabCountActive]}>
                  {lane.label} ({lane.rowCount})
                </Text>
                <View style={[styles.segmentUnderline, active && styles.segmentUnderlineActive]} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.sortBar}>
        <Text style={styles.sortBarText}>
          Live Auctions - Sale Date -{' '}
          {sortDirection === 'asc' ? 'Soonest to Latest' : 'Latest to Soonest'}
        </Text>

        <View style={styles.sortBarActions}>
          {data.lastBidExecution ? (
            <TouchableOpacity
              style={styles.utilityButton}
              onPress={() => setDiagnosticsModalVisible(true)}
            >
              <Ionicons name="pulse-outline" size={15} color={Colors.brandBlueLight} />
              <Text style={styles.utilityButtonText}>Diagnostics</Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.sortIconButton}
            onPress={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))}
          >
            <Ionicons name="swap-vertical-outline" size={18} color={Colors.white} />
          </TouchableOpacity>
        </View>
      </View>

      {activeLane ? (
        activeRows.length === 0 ? (
          <View style={styles.emptyShell}>
            <EmptyState
              icon="car-outline"
              message="No live lots in this lane"
              subtitle={
                activeLane.emptyMessage ?? 'Run a Copart sync and this lane will populate here.'
              }
            />
          </View>
        ) : (
          <View style={styles.listShell}>
            {activeRows.map((row, index) => {
              const detailLines = buildAuctionDetailLines(row);
              const activity = formatRowActivity(row);
              const rowValue = getRowValue(row);

              return (
                <TouchableOpacity
                  key={buildLaneRowKey(activeLane.key, row, index)}
                  style={styles.auctionRow}
                  activeOpacity={0.9}
                  onPress={() => openSecureAuction(row)}
                >
                  <Text style={styles.auctionTime}>{formatAuctionTime(row.auctionDate)}</Text>

                  <View style={styles.auctionRowCenter}>
                    {detailLines.map((line, lineIndex) => (
                      <Text
                        key={`${buildLaneRowKey(activeLane.key, row, index)}-${lineIndex}`}
                        style={lineIndex === 0 ? styles.auctionHeadline : styles.auctionDetailLine}
                        numberOfLines={1}
                      >
                        {line}
                      </Text>
                    ))}
                  </View>

                  <View style={styles.auctionRowRight}>
                    <Text style={styles.auctionRowValue}>{rowValue ?? 'Open'}</Text>
                    <Text style={styles.auctionRowStatus}>{activity}</Text>
                    <View style={styles.auctionRowRightFooter}>
                      {canPlaceBid && activeLane.key !== 'lots-won' && row.vehicleId ? (
                        <TouchableOpacity
                          style={styles.rowBidPill}
                          onPress={(event) => {
                            event.stopPropagation();
                            openBidModal(row);
                          }}
                        >
                          <Text style={styles.rowBidPillText}>Bid</Text>
                        </TouchableOpacity>
                      ) : null}

                      <Ionicons name="chevron-forward" size={22} color="#9ba0aa" />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )
      ) : null}

      <View style={styles.bottomToolbar}>
        <TouchableOpacity
          style={styles.bottomSortButton}
          onPress={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))}
        >
          <Ionicons name="swap-vertical-outline" size={20} color={Colors.white} />
          <Text style={styles.bottomSortButtonText}>Sort</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={auctionModalVisible}
        animationType="slide"
        onRequestClose={closeSecureAuction}
      >
        <View style={styles.auctionModalScreen}>
          <View style={[styles.auctionModalHeader, { paddingTop: insets.top + 12 }]}>
            <TouchableOpacity style={styles.auctionBackButton} onPress={closeSecureAuction}>
              <Ionicons name="chevron-back" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.auctionHeaderCopy}>
              <Text style={styles.auctionHeaderEyebrow}>Secure lane</Text>
              <Text style={styles.auctionHeaderTitle} numberOfLines={1}>
                {selectedAuctionRow?.label ?? `Lot ${selectedAuctionRow?.lotNumber ?? ''}`}
              </Text>
            </View>
            <View style={styles.auctionHeaderPill}>
              <Ionicons name="shield-checkmark" size={16} color={Colors.highlightSoft} />
            </View>
          </View>

          <View style={styles.auctionStateRow}>
            <View style={styles.auctionStateCard}>
              <Text style={styles.auctionStateLabel}>Lot</Text>
              <Text style={styles.auctionStateValue} numberOfLines={1}>
                {auctionState.currentLot ?? selectedAuctionRow?.lotNumber ?? 'Pending'}
              </Text>
            </View>
            <View style={styles.auctionStateCard}>
              <Text style={styles.auctionStateLabel}>Current bid</Text>
              <Text style={styles.auctionStateValue} numberOfLines={1}>
                {formatMoney(auctionState.currentBid) ?? '$0'}
              </Text>
            </View>
            <View style={styles.auctionStateCard}>
              <Text style={styles.auctionStateLabel}>Timer</Text>
              <Text style={styles.auctionStateValue} numberOfLines={1}>
                {formatMillisecondsRemaining(auctionState.timeRemaining)}
              </Text>
            </View>
            <View style={styles.auctionStateCard}>
              <Text style={styles.auctionStateLabel}>My status</Text>
              <Text style={styles.auctionStateValue} numberOfLines={1}>
                {auctionState.myBidStatus}
              </Text>
            </View>
          </View>

          <View style={styles.auctionStateMetaCard}>
            <Text style={styles.auctionStateMetaText}>{`Lane status: ${auctionState.status}`}</Text>
            <Text style={styles.auctionStateMetaText}>
              {`Tracked max: ${formatMoney(auctionState.myBidAmount) ?? '$0'}`}
            </Text>
          </View>

          <View style={styles.auctionWebViewShell}>
            {!secureAuctionError && (secureAuctionLoading || !secureAuctionSession) ? (
              <View style={styles.auctionFeedbackWrap}>
                <View style={styles.auctionFeedbackCard}>
                  <ActivityIndicator size="large" color={Colors.highlightSoft} />
                  <Text style={styles.auctionFeedbackTitle}>Preparing secure lane</Text>
                  <Text style={styles.auctionFeedbackText}>
                    Establishing the authenticated Copart WebView session before entering the live
                    auction.
                  </Text>
                </View>
              </View>
            ) : null}

            {secureAuctionError ? (
              <View style={styles.auctionFeedbackWrap}>
                <View style={styles.auctionFeedbackCard}>
                  <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
                  <Text style={styles.auctionFeedbackTitle}>Secure lane unavailable</Text>
                  <Text style={styles.auctionFeedbackText}>{secureAuctionError}</Text>
                  <TouchableOpacity
                    style={styles.auctionRetryButton}
                    onPress={() => void reloadSecureAuction()}
                  >
                    <Text style={styles.auctionRetryText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {secureAuctionSession ? (
              <CopartWebView
                ref={liveAuctionWebViewRef}
                initialUrl={secureAuctionSession.proxyUrl}
                cookies={secureAuctionSession.cookies}
                lotNumber={selectedAuctionRow?.lotNumber}
                vehicleId={selectedAuctionRow?.vehicleId ?? null}
                onBidAttempt={handleSecureBidAttempt}
                onBidConfirmed={handleSecureBidConfirmed}
                onJoinAuction={handleJoinAuction}
                onWebSocketMessage={handleWebSocketReceive}
                onError={(message) => Alert.alert('WebView Error', message)}
                onProxySessionExpired={recoverExpiredProxySession}
                messageHandlers={{
                  COPART_ADAPTER_READY: handleCopartAdapterReady,
                  AUTO_JOIN_DONE: handleAutoJoinDone,
                }}
              />
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={bidModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setBidModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={styles.modalCopy}>
                <Text style={styles.modalTitle}>Place Live Bid</Text>
                <Text style={styles.modalSubtitle}>
                  {selectedRow?.label ?? `Lot ${selectedRow?.lotNumber ?? ''}`}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setBidModalVisible(false)}>
                <Ionicons name="close" size={20} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>Bid amount</Text>
            <View style={styles.inputShell}>
              <Text style={styles.inputPrefix}>$</Text>
              <TextInput
                style={styles.input}
                value={bidAmount}
                onChangeText={setBidAmount}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={Colors.textMuted}
              />
            </View>

            <TouchableOpacity
              style={[
                styles.modalPrimaryButton,
                placeBid.loading && styles.modalPrimaryButtonDisabled,
              ]}
              onPress={() => void submitBid()}
              disabled={placeBid.loading}
            >
              {placeBid.loading ? (
                <ActivityIndicator size="small" color={Colors.background} />
              ) : (
                <Text style={styles.modalPrimaryButtonText}>Submit Bid</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal
        visible={diagnosticsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setDiagnosticsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, styles.diagnosticsSheet]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalCopy}>
                <Text style={styles.modalTitle}>Remote Bid Diagnostics</Text>
                <Text style={styles.modalSubtitle}>
                  {data.lastBidExecution
                    ? `Lot ${data.lastBidExecution.lotNumber} · ${formatMoney(data.lastBidExecution.amount) ?? '$0'}`
                    : 'No recent remote bid available.'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setDiagnosticsModalVisible(false)}>
                <Ionicons name="close" size={20} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {data.lastBidExecution ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.diagnosticsContent}
              >
                <StatusBadge status={data.lastBidExecution.accepted ? 'success' : 'failed'} />
                <Text style={styles.diagnosticsLead}>{data.lastBidExecution.message}</Text>
                <Text style={styles.diagnosticsMeta}>
                  Status: {formatStatus(data.lastBidExecution.liveBidStatus)}
                </Text>
                <Text style={styles.diagnosticsMeta}>
                  Current page: {data.lastBidExecution.currentUrl}
                </Text>

                {data.lastBidExecution.diagnostics.map((entry, index) => (
                  <View key={`${entry.at}-${entry.step}-${index}`} style={styles.diagnosticRow}>
                    <View style={styles.diagnosticBullet}>
                      <Ionicons
                        name={
                          entry.status === 'success'
                            ? 'checkmark'
                            : entry.status === 'error'
                              ? 'alert'
                              : 'information'
                        }
                        size={12}
                        color={
                          entry.status === 'success'
                            ? Colors.success
                            : entry.status === 'error'
                              ? Colors.danger
                              : Colors.highlightSoft
                        }
                      />
                    </View>
                    <View style={styles.diagnosticCopy}>
                      <Text style={styles.diagnosticStep}>{formatStatus(entry.step)}</Text>
                      <Text style={styles.diagnosticMessage}>{entry.message}</Text>
                      <Text style={styles.diagnosticAt}>
                        {new Date(entry.at).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.diagnosticsLead}>
                No recent remote bid diagnostics available yet.
              </Text>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  auctionsScreen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  auctionsContent: {
    paddingBottom: 120,
    gap: 14,
  },
  segmentShell: {
    marginHorizontal: 16,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    overflow: 'hidden',
    ...Shadows.sm,
  },
  segmentTabs: {
    minWidth: '100%',
  },
  segmentTab: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingTop: 16,
    paddingHorizontal: 20,
    backgroundColor: Colors.card,
  },
  segmentTabCount: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  segmentTabCountActive: {
    color: Colors.slate,
  },
  segmentUnderline: {
    marginTop: 12,
    width: '100%',
    height: 4,
    backgroundColor: 'transparent',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  segmentUnderlineActive: {
    backgroundColor: Colors.highlightSoft,
  },
  sortBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginHorizontal: 16,
    backgroundColor: Colors.cardAlt,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  sortBarText: {
    ...Typography.label,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    color: Colors.slate,
  },
  sortBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  utilityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  utilityButtonText: {
    fontSize: 11,
    color: Colors.brandBlue,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  sortIconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.highlightSoftLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyShell: {
    paddingHorizontal: 12,
    paddingVertical: 16,
  },
  listShell: {
    marginHorizontal: 16,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    overflow: 'hidden',
    ...Shadows.md,
  },
  auctionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 112,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    backgroundColor: Colors.card,
  },
  auctionTime: {
    ...Typography.label,
    width: 96,
    fontSize: 13,
    color: Colors.slate,
    fontWeight: '600',
  },
  auctionRowCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
  },
  auctionHeadline: {
    ...Typography.h5,
    fontSize: 13,
    color: Colors.slate,
    textAlign: 'center',
  },
  auctionDetailLine: {
    ...Typography.bodySm,
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  auctionRowRight: {
    width: 96,
    alignItems: 'flex-end',
    gap: 3,
  },
  auctionRowValue: {
    ...Typography.h5,
    color: Colors.slate,
  },
  auctionRowStatus: {
    ...Typography.labelSm,
    color: Colors.danger,
    fontWeight: '600',
  },
  auctionRowRightFooter: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowBidPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: 'rgba(212,160,23,0.22)',
  },
  rowBidPillText: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  bottomToolbar: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 4,
  },
  bottomSortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  bottomSortButtonText: {
    ...Typography.label,
    color: Colors.slate,
  },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingTop: 0,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  content: {
    paddingBottom: 110,
    gap: 14,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.highlightSoftLight,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadius,
    padding: 14,
    gap: 5,
    ...Shadows.sm,
  },
  auditCard: {
    marginHorizontal: 16,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    padding: 18,
    gap: 12,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  auditHeader: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  auditCopy: {
    flex: 1,
    gap: 4,
  },
  auditEyebrow: {
    fontSize: 10,
    color: Colors.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    fontWeight: '700',
  },
  auditTitle: {
    fontSize: 18,
    color: Colors.slate,
    fontWeight: '700',
  },
  auditMessage: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  auditMetricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  auditActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  auditTimestamp: {
    flex: 1,
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  summaryLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  summaryValue: {
    ...Typography.h2,
    color: Colors.slate,
  },
  counterRow: {
    gap: 8,
    paddingHorizontal: 16,
    paddingRight: 24,
  },
  counterCard: {
    minWidth: 110,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
    ...Shadows.sm,
  },
  counterValue: {
    ...Typography.h2,
    color: Colors.slate,
  },
  counterLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  laneTabs: {
    gap: 10,
    paddingHorizontal: 16,
    paddingRight: 24,
  },
  laneTab: {
    minWidth: 140,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  laneTabActive: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: 'rgba(212,160,23,0.18)',
  },
  laneTabEyebrow: {
    fontSize: 10,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontWeight: '700',
  },
  laneTabEyebrowActive: {
    color: Colors.highlightSoft,
  },
  laneTabText: {
    fontSize: 15,
    color: Colors.slate,
    fontWeight: '700',
  },
  laneTabTextActive: {
    color: Colors.highlightSoft,
  },
  section: {
    paddingHorizontal: 16,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionEyebrow: {
    fontSize: 10,
    color: Colors.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 21,
    color: Colors.slate,
    fontWeight: '700',
  },
  sectionAccent: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  liveNowCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  liveNowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  liveNowCopy: {
    flex: 1,
    gap: 4,
  },
  liveNowTitle: {
    fontSize: 20,
    color: Colors.slate,
    fontWeight: '700',
  },
  liveNowSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  liveNowList: {
    gap: 8,
  },
  liveNowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  liveNowRowCopy: {
    flex: 1,
    gap: 3,
  },
  liveNowRowLot: {
    fontSize: 10,
    color: Colors.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontWeight: '700',
  },
  liveNowRowTitle: {
    fontSize: 14,
    color: Colors.slate,
    fontWeight: '700',
  },
  liveNowRowMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  liveCard: {
    backgroundColor: Colors.card,
    borderRadius: 8,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
    shadowColor: Colors.slate,
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  liveCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  liveCardTopRight: {
    alignItems: 'flex-end',
    gap: 8,
  },
  liveCardCopy: {
    flex: 1,
    gap: 4,
  },
  enterAuctionHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  enterAuctionHintText: {
    fontSize: 10,
    color: Colors.highlightSoft,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  lotLabel: {
    fontSize: 11,
    color: Colors.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    fontWeight: '700',
  },
  vehicleLabel: {
    fontSize: 17,
    color: Colors.slate,
    fontWeight: '700',
  },
  locationLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  detailChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  detailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  detailChipText: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  amountRow: {
    flexDirection: 'row',
    gap: 8,
  },
  valueCard: {
    flex: 1,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 4,
    padding: 11,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 4,
  },
  valueLabel: {
    fontSize: 10,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  valueText: {
    fontSize: 15,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  highlightWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  highlightChip: {
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  highlightChipText: {
    fontSize: 11,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  secondaryButtonText: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.gold,
  },
  primaryButtonDisabled: {
    opacity: 0.45,
  },
  primaryButtonText: {
    fontSize: 12,
    color: Colors.textInverse,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    gap: 16,
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  diagnosticsSheet: {
    maxHeight: '82%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalCopy: {
    flex: 1,
    gap: 4,
  },
  modalTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  modalSubtitle: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  inputLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.inputBg,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
  },
  inputPrefix: {
    fontSize: 20,
    color: Colors.textSecondary,
    marginRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 22,
    color: Colors.slate,
    fontWeight: '700',
    paddingVertical: 16,
  },
  modalPrimaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.gold,
    borderRadius: Spacing.cardRadiusSm,
    paddingVertical: 16,
    minHeight: Spacing.btnH,
  },
  modalPrimaryButtonDisabled: {
    opacity: 0.7,
  },
  modalPrimaryButtonText: {
    ...Typography.h5,
    fontSize: 15,
    color: Colors.background,
  },
  auctionModalScreen: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  auctionModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  auctionBackButton: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  auctionHeaderCopy: {
    flex: 1,
    gap: 2,
  },
  auctionHeaderEyebrow: {
    ...Typography.eyebrow,
    color: Colors.highlightSoft,
  },
  auctionHeaderTitle: {
    ...Typography.h3,
    color: Colors.white,
  },
  auctionHeaderPill: {
    width: 44,
    height: 44,
    borderRadius: Spacing.cardRadiusSm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.highlightSoftLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  auctionStateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 16,
  },
  auctionStateCard: {
    flexGrow: 1,
    minWidth: '46%',
    backgroundColor: 'rgba(19, 26, 45, 0.92)',
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  auctionStateLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  auctionStateValue: {
    ...Typography.h4,
    color: Colors.white,
  },
  auctionStateMetaCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: 'rgba(19, 26, 45, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  auctionStateMetaText: {
    ...Typography.labelSm,
    color: Colors.textSecondary,
  },
  auctionWebViewShell: {
    flex: 1,
    overflow: 'hidden',
  },
  auctionFeedbackWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: Colors.black,
  },
  auctionFeedbackCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 12,
    padding: 24,
    borderRadius: Spacing.cardRadius,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  auctionFeedbackTitle: {
    ...Typography.h3,
    color: Colors.slate,
    textAlign: 'center',
  },
  auctionFeedbackText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  auctionRetryButton: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: Colors.highlightSoft,
  },
  auctionRetryText: {
    ...Typography.label,
    color: Colors.background,
  },
  diagnosticsContent: {
    gap: 12,
    paddingBottom: 8,
  },
  diagnosticsLead: {
    fontSize: 14,
    color: Colors.slate,
    lineHeight: 20,
  },
  diagnosticsMeta: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
  diagnosticRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadiusSm,
    padding: 14,
  },
  diagnosticBullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 1,
  },
  diagnosticCopy: {
    flex: 1,
    gap: 4,
  },
  diagnosticStep: {
    ...Typography.label,
    color: Colors.slate,
  },
  diagnosticMessage: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  diagnosticAt: {
    ...Typography.labelSm,
    color: Colors.textMuted,
  },
});
