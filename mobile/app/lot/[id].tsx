import { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  Modal,
} from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Colors from '../../constants/colors';
import Shadows from '../../constants/shadows';
import Spacing from '../../constants/spacing';
import Typography from '../../constants/typography';
import { LotInsightsCard } from '../../components/LotInsightsCard';
import MobileHeader from '../../components/MobileHeader';
import ProgressiveImage from '../../components/ProgressiveImage';
import { useAuthStore } from '../../store/auth-store';
import { useGetOne } from '../../hooks/useApi';
import { post } from '../../lib/api';

type VehicleBid = {
  id: string;
  amount: number | string;
  status: string;
  createdAt: string;
  broker?: {
    id: string;
    user?: {
      name: string;
    };
  } | null;
  customer?: {
    id: string;
    user?: {
      name: string;
    };
  } | null;
};

type VehiclePurchase = {
  id: string;
  finalPrice: number | string;
  fees: number | string;
  totalCost: number | string;
  createdAt: string;
  invoice?: {
    id: string;
    externalInvoiceNo: string | null;
    status: string;
    subtotal: number | string | null;
    fees: number | string | null;
    total: number | string;
    amountPaid: number;
    balanceDue: number;
    dueAt: string | null;
    paymentsCount: number;
  } | null;
};

type VehicleDetail = {
  id: string;
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  platform: 'copart' | 'iaai';
  status: string;
  dealerId: string;
  brokerId: string;
  customerId: string;
  sellerName?: string | null;
  imageUrl?: string | null;
  imageUrls?: string[];
  sellerHighlights?: string[];
  specifications?: Record<string, string>;
  createdAt: string;
  purchase?: VehiclePurchase | null;
  bids?: VehicleBid[];
  aiReview?: {
    confidence: number;
    disclaimer: string;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string; detail: string }>;
  };
  scrapeAudit?: {
    status: 'ready' | 'review-needed' | 'not-ready';
    issues: Array<{ severity: 'info' | 'warning' | 'high'; detail: string }>;
  };
};

type BrokerOption = {
  id: string;
  user: {
    name: string;
  };
};

type PaginatedResponse<T> = {
  data: T[];
  total: number;
};

type ImportedCopartLot = {
  vehicleId: string;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function formatStatusLabel(status: string) {
  return status === 'won'
    ? 'Purchased'
    : status.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function getDetailCopy(role: string | undefined) {
  if (role === 'customer') {
    return {
      eyebrow: 'Vehicle record',
      subtitle:
        'Review the vehicle record, purchase pricing, invoice progress, and recent auction activity visible to your account.',
    };
  }

  return {
    eyebrow: 'Purchased inventory',
    subtitle:
      'Review purchase pricing, assignment details, and the recent auction activity tied to this vehicle.',
  };
}

function getAssignmentTitle(role: string | undefined) {
  return role === 'customer' ? 'Account Access' : 'Inventory Assignment';
}

export default function LotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const userRole = useAuthStore((state) => state.user?.role);
  const authToken = useAuthStore((state) => state.token);
  const copy = useMemo(() => getDetailCopy(userRole), [userRole]);
  const assignmentTitle = useMemo(() => getAssignmentTitle(userRole), [userRole]);

  // Detect if the id parameter is a numeric Copart lot number (6–10 digits)
  const isPublicCopartLot = useMemo(() => /^\d{6,10}$/.test(id ?? ''), [id]);

  const endpoint = isPublicCopartLot
    ? authToken
      ? `/ai/authenticated-copart-lot?lotNumber=${id}`
      : `/public/vehicles/copart-lot?lotNumber=${id}`
    : `/vehicles/${id}`;

  const {
    data: vehicle,
    initialLoading,
    refreshing,
    error,
    refresh,
  } = useGetOne<VehicleDetail>(endpoint);

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [fullscreenImageIndex, setFullscreenImageIndex] = useState<number | null>(null);
  const [preBidAmount, setPreBidAmount] = useState('');
  const [selectedBrokerId, setSelectedBrokerId] = useState('');
  const [submittingPreBid, setSubmittingPreBid] = useState(false);
  const [brokerPickerVisible, setBrokerPickerVisible] = useState(false);
  const [preBidFeedback, setPreBidFeedback] = useState<string | null>(null);
  const isCustomer = userRole === 'customer';
  const canPlacePreBid =
    Boolean(authToken) && ['admin', 'dealer', 'broker', 'customer'].includes(userRole ?? '');
  const { data: brokersData } = useGetOne<PaginatedResponse<BrokerOption>>(
    isCustomer ? '/brokers?limit=100&offset=0' : null,
  );
  const brokerOptions = brokersData?.data ?? [];

  useEffect(() => {
    if (isCustomer && brokerOptions.length === 1) {
      setSelectedBrokerId(brokerOptions[0].id);
    }
  }, [brokerOptions, isCustomer]);

  const images = useMemo(() => {
    if (!vehicle) return [];
    const allImages = Array.from(
      new Set(
        [vehicle.imageUrl, ...(vehicle.imageUrls ?? [])].filter((url): url is string =>
          Boolean(url),
        ),
      ),
    );
    return allImages;
  }, [vehicle]);

  const vehicleName = useMemo(() => {
    if (!vehicle) return 'Vehicle';
    return (
      [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
      `Lot ${vehicle.lotNumber}`
    );
  }, [vehicle]);

  const bids = vehicle?.bids ?? [];
  const invoiceSummary = vehicle?.purchase?.invoice ?? null;
  const selectedBroker = brokerOptions.find((broker) => broker.id === selectedBrokerId);

  const canSubmitTrackedPreBid =
    !isPublicCopartLot &&
    canPlacePreBid &&
    Boolean(vehicle && ['watching', 'bidding'].includes(vehicle.status));
  const showPreBidCard = (isPublicCopartLot && canPlacePreBid) || canSubmitTrackedPreBid;

  const submitPreBid = async () => {
    if (!vehicle || !showPreBidCard) return;

    const amount = Number(preBidAmount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) {
      setPreBidFeedback('Enter a positive maximum amount.');
      return;
    }
    if (isPublicCopartLot && isCustomer && !selectedBrokerId) {
      setPreBidFeedback('Choose the broker who should review this request.');
      return;
    }

    setSubmittingPreBid(true);
    setPreBidFeedback(null);
    try {
      if (isPublicCopartLot) {
        const imported = await post<ImportedCopartLot, { lotInput: string; brokerId?: string }>(
          '/vehicles/import/copart-lot',
          { lotInput: vehicle.lotNumber, ...(isCustomer ? { brokerId: selectedBrokerId } : {}) },
        );
        await post('/bids', {
          vehicleId: imported.vehicleId,
          amount,
          source: 'desk',
          ...(isCustomer ? { brokerId: selectedBrokerId } : {}),
        });
      } else {
        await post('/bids', {
          vehicleId: vehicle.id,
          ...(vehicle.brokerId ? { brokerId: vehicle.brokerId } : {}),
          ...(vehicle.customerId ? { customerId: vehicle.customerId } : {}),
          amount,
          source: 'desk',
        });
      }
      setPreBidAmount('');
      Alert.alert(
        isCustomer ? 'Pre-bid request submitted' : 'Pre-bid submitted',
        isCustomer
          ? 'Your request is awaiting broker review.'
          : 'Your maximum bid has been recorded for this lot.',
      );
      router.push('/bids');
    } catch (submitError) {
      setPreBidFeedback(
        submitError instanceof Error ? submitError.message : 'Unable to submit this pre-bid.',
      );
    } finally {
      setSubmittingPreBid(false);
    }
  };

  if (initialLoading) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <ActivityIndicator size="large" color={Colors.highlightSoft} />
          </View>
          <Text style={styles.feedbackTitle}>
            {isPublicCopartLot ? 'Fetching Copart Lot' : 'Loading vehicle'}
          </Text>
          <Text style={styles.feedbackText}>
            {isPublicCopartLot
              ? 'Loading Copart details directly from live auction server...'
              : 'Pulling pricing, assignment, and activity details for this inventory record.'}
          </Text>
        </View>
      </View>
    );
  }

  if (error || !vehicle) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.feedbackCard}>
          <View style={styles.feedbackIconWrap}>
            <Ionicons name="alert-circle-outline" size={28} color={Colors.danger} />
          </View>
          <Text style={styles.feedbackTitle}>
            {isPublicCopartLot ? 'Copart Lot Unavailable' : 'Vehicle unavailable'}
          </Text>
          <Text style={styles.errorText}>{error || 'Vehicle not found.'}</Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              void refresh();
            }}
          >
            <Text style={styles.primaryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          showPreBidCard ? { paddingBottom: 110 + insets.bottom } : null,
        ]}
      >
        <Stack.Screen options={{ title: vehicleName }} />

        <MobileHeader
          eyebrow={isPublicCopartLot ? 'Live Copart Lot' : copy.eyebrow}
          title={vehicleName}
          subtitle={
            isPublicCopartLot ? 'Scraped live from Copart public bidding registry.' : copy.subtitle
          }
          statusText={
            refreshing
              ? 'Refreshing...'
              : isPublicCopartLot
                ? 'Monitoring'
                : formatStatusLabel(vehicle.status)
          }
          backLabel="Back"
          onBackPress={() => router.back()}
          containerStyle={{
            marginHorizontal: 0,
            borderRadius: 0,
            borderLeftWidth: 0,
            borderRightWidth: 0,
            borderTopWidth: 0,
            marginBottom: 0,
          }}
        />

        {images.length > 0 ? (
          <View style={styles.carouselContainer}>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={(event) => {
                const offsetX = event.nativeEvent.contentOffset.x;
                const slideWidth = event.nativeEvent.layoutMeasurement.width || windowWidth;
                const slide = Math.round(offsetX / slideWidth);
                if (slide !== activeImageIndex) {
                  setActiveImageIndex(slide);
                }
              }}
              scrollEventThrottle={16}
            >
              {images.map((imgUrl, index) => (
                <TouchableOpacity
                  key={index}
                  activeOpacity={0.9}
                  onPress={() => setFullscreenImageIndex(index)}
                >
                  <Image
                    source={{ uri: imgUrl }}
                    style={[styles.carouselImage, { width: windowWidth }]}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
            {images.length > 1 ? (
              <View style={styles.paginationContainer}>
                <View style={styles.paginationBadge}>
                  <Text style={styles.paginationText}>
                    {activeImageIndex + 1} / {images.length}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <ProgressiveImage uri={null} style={styles.image} placeholderLabel="No lot photos" />
        )}

        {/* Fullscreen Image Preview Modal */}
        <Modal
          visible={fullscreenImageIndex !== null}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setFullscreenImageIndex(null)}
        >
          <View style={styles.modalBackground}>
            <TouchableOpacity
              style={styles.modalCloseButton}
              onPress={() => setFullscreenImageIndex(null)}
              activeOpacity={0.7}
            >
              <Ionicons name="close" size={28} color={Colors.white} />
            </TouchableOpacity>
            {fullscreenImageIndex !== null && (
              <View style={styles.modalContent}>
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  contentOffset={{ x: (fullscreenImageIndex ?? 0) * windowWidth, y: 0 }}
                  onScroll={(event) => {
                    const offsetX = event.nativeEvent.contentOffset.x;
                    const slideWidth = event.nativeEvent.layoutMeasurement.width || windowWidth;
                    const slide = Math.round(offsetX / slideWidth);
                    setFullscreenImageIndex(slide);
                  }}
                  scrollEventThrottle={16}
                >
                  {images.map((imgUrl, index) => (
                    <View
                      key={index}
                      style={{
                        width: windowWidth,
                        height: windowHeight,
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <Image source={{ uri: imgUrl }} style={styles.fullscreenImage} />
                    </View>
                  ))}
                </ScrollView>

                {images.length > 1 ? (
                  <View style={[styles.paginationContainer, { bottom: 40 }]}>
                    <View style={styles.paginationBadge}>
                      <Text style={styles.paginationText}>
                        {(fullscreenImageIndex ?? 0) + 1} / {images.length}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        </Modal>

        <View style={[styles.detailsContainer, { paddingTop: 0 }]}>
          <View style={styles.metricRow}>
            <MetricCard
              icon="ribbon-outline"
              label="Status"
              value={isPublicCopartLot ? 'Watching' : formatStatusLabel(vehicle.status)}
            />
            <MetricCard
              icon="globe-outline"
              label="Platform"
              value={(vehicle.platform ?? 'copart').toUpperCase()}
            />
            <MetricCard
              icon="cash-outline"
              label="Est. Value"
              value={vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}
            />
            <MetricCard
              icon="business-outline"
              label="Seller"
              value={vehicle.sellerName || 'Public'}
            />
          </View>

          <LotInsightsCard
            vin={vehicle.vin}
            year={vehicle.year}
            odometer={vehicle.odometer}
            damage={vehicle.damage}
            titleCode={vehicle.titleCode}
            estimatedValue={vehicle.estimatedValue}
            canDecodeVin={Boolean(authToken)}
            onApplyBidAmount={(amount) => {
              setPreBidAmount(String(amount));
              setPreBidFeedback(null);
            }}
          />

          {showPreBidCard ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{isCustomer ? 'Request a Pre-bid' : 'Pre-bid'}</Text>
              <Text style={styles.supportingText}>
                {isCustomer
                  ? 'Choose your broker and request a maximum bid for review before the sale.'
                  : 'Track this lot and set the maximum amount to submit before the live sale.'}
              </Text>
              {isPublicCopartLot && isCustomer ? (
                <TouchableOpacity
                  style={styles.brokerPickerButton}
                  onPress={() => setBrokerPickerVisible(true)}
                >
                  <View>
                    <Text style={styles.brokerPickerLabel}>Reviewing Broker</Text>
                    <Text style={styles.brokerPickerValue}>
                      {selectedBroker?.user.name ??
                        (brokerOptions.length === 0 ? 'No brokers available' : 'Select broker')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={20} color={Colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
              <TextInput
                value={preBidAmount}
                onChangeText={setPreBidAmount}
                keyboardType="decimal-pad"
                placeholder="Maximum amount"
                placeholderTextColor={Colors.textMuted}
                style={styles.preBidInput}
              />
              {preBidFeedback ? <Text style={styles.preBidFeedback}>{preBidFeedback}</Text> : null}
              <TouchableOpacity
                style={[
                  styles.primaryButton,
                  (submittingPreBid || (isCustomer && !selectedBrokerId)) && styles.buttonDisabled,
                ]}
                onPress={() => void submitPreBid()}
                disabled={submittingPreBid || (isCustomer && !selectedBrokerId)}
              >
                {submittingPreBid ? (
                  <ActivityIndicator color={Colors.white} />
                ) : (
                  <>
                    <Ionicons name="hammer-outline" size={18} color={Colors.white} />
                    <Text style={styles.primaryButtonText}>
                      {isCustomer ? 'Request Pre-bid' : 'Submit Pre-bid'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          {vehicle.aiReview ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>AI Lot Advisory</Text>
              <Text style={styles.supportingText}>
                {vehicle.aiReview.confidence}% data confidence. {vehicle.aiReview.disclaimer}
              </Text>
              {vehicle.aiReview.signals.slice(0, 3).map((signal, index) => (
                <View key={`${signal.title}-${index}`} style={styles.detailRow}>
                  <Ionicons
                    name={
                      signal.severity === 'high' ? 'alert-circle' : 'information-circle-outline'
                    }
                    size={16}
                    color={signal.severity === 'high' ? Colors.danger : Colors.highlightSoft}
                  />
                  <View style={styles.detailRowContent}>
                    <Text style={styles.detailLabel}>{signal.title}</Text>
                    <Text style={styles.detailValue}>{signal.detail}</Text>
                  </View>
                </View>
              ))}
              {vehicle.scrapeAudit ? (
                <Text style={styles.supportingText}>
                  Scrape audit: {vehicle.scrapeAudit.status.replace(/-/g, ' ')}
                  {vehicle.scrapeAudit.issues[0]
                    ? ` · ${vehicle.scrapeAudit.issues[0].detail}`
                    : ''}
                </Text>
              ) : null}
            </View>
          ) : null}

          {!isPublicCopartLot && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Purchase Ledger</Text>
              {vehicle.purchase ? (
                <>
                  <View style={styles.ledgerGrid}>
                    <LedgerItem
                      label="Final Price"
                      value={usd.format(Number(vehicle.purchase.finalPrice))}
                    />
                    <LedgerItem label="Fees" value={usd.format(Number(vehicle.purchase.fees))} />
                    <LedgerItem
                      label="Total Cost"
                      value={usd.format(Number(vehicle.purchase.totalCost))}
                      accent
                    />
                    <LedgerItem
                      label="Recorded At"
                      value={new Date(vehicle.purchase.createdAt).toLocaleDateString('en-US')}
                    />
                  </View>

                  {invoiceSummary ? (
                    <View style={styles.billingCard}>
                      <View style={styles.billingHeaderRow}>
                        <View style={styles.billingHeaderCopy}>
                          <Text style={styles.billingTitle}>Billing Snapshot</Text>
                          <Text style={styles.supportingText}>
                            Invoice totals and posted payment progress for this purchase.
                          </Text>
                        </View>
                        <StatusChip status={invoiceSummary.status} />
                      </View>

                      <View style={styles.ledgerGrid}>
                        <LedgerItem
                          label="Invoice Total"
                          value={usd.format(Number(invoiceSummary.total))}
                        />
                        <LedgerItem
                          label="Amount Paid"
                          value={usd.format(Number(invoiceSummary.amountPaid))}
                        />
                        <LedgerItem
                          label="Balance Due"
                          value={usd.format(Number(invoiceSummary.balanceDue))}
                          accent
                        />
                        <LedgerItem
                          label="Payments Recorded"
                          value={String(invoiceSummary.paymentsCount)}
                        />
                      </View>

                      <View style={styles.ledgerGrid}>
                        <LedgerItem
                          label="Invoice Number"
                          value={invoiceSummary.externalInvoiceNo ?? 'Internal draft'}
                        />
                        <LedgerItem
                          label="Subtotal"
                          value={
                            invoiceSummary.subtotal == null
                              ? '—'
                              : usd.format(Number(invoiceSummary.subtotal))
                          }
                        />
                        <LedgerItem
                          label="Invoice Fees"
                          value={
                            invoiceSummary.fees == null
                              ? '—'
                              : usd.format(Number(invoiceSummary.fees))
                          }
                        />
                        <LedgerItem
                          label="Due Date"
                          value={
                            invoiceSummary.dueAt
                              ? new Date(invoiceSummary.dueAt).toLocaleDateString('en-US')
                              : 'Open'
                          }
                        />
                      </View>

                      <TouchableOpacity
                        style={styles.secondaryButton}
                        onPress={() => router.push(`/invoices/${invoiceSummary.id}`)}
                      >
                        <Text style={styles.secondaryButtonText}>Open Invoice Details</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={styles.supportingText}>
                      Billing totals have not been attached to this purchase yet.
                    </Text>
                  )}
                </>
              ) : (
                <Text style={styles.supportingText}>
                  Purchase pricing has not been recorded yet for this vehicle.
                </Text>
              )}
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Vehicle Profile</Text>
            <View style={styles.profileGrid}>
              <ProfileItem icon="barcode-outline" label="VIN" value={vehicle.vin} />
              <ProfileItem icon="location-outline" label="Location" value={vehicle.location} />
              <ProfileItem
                icon="document-text-outline"
                label="Title Code"
                value={vehicle.titleCode}
              />
              <ProfileItem icon="speedometer-outline" label="Odometer" value={vehicle.odometer} />
              <ProfileItem
                icon="calendar-outline"
                label="Auction Date"
                value={
                  vehicle.auctionDate
                    ? new Date(vehicle.auctionDate).toLocaleDateString('en-US')
                    : null
                }
              />
              <ProfileItem icon="alert-circle-outline" label="Damage" value={vehicle.damage} />
            </View>
            {vehicle.description ? (
              <Text style={styles.notesText}>{vehicle.description}</Text>
            ) : null}
            {Object.keys(vehicle.specifications ?? {}).length > 0 ? (
              <View style={{ marginTop: 12 }}>
                <Text style={styles.metricLabel}>Copart Specifications</Text>
                <View style={[styles.profileGrid, { marginTop: 8 }]}>
                  {Object.entries(vehicle.specifications ?? {}).map(([label, value]) => (
                    <ProfileItem
                      key={label}
                      icon="information-circle-outline"
                      label={label}
                      value={value}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {vehicle.sellerHighlights && vehicle.sellerHighlights.length > 0 ? (
              <View style={{ marginTop: 12 }}>
                <Text style={styles.metricLabel}>Seller Highlights</Text>
                <Text style={[styles.profileValue, { marginTop: 4, marginLeft: 8 }]}>
                  {vehicle.sellerHighlights.join(' · ')}
                </Text>
              </View>
            ) : null}
          </View>

          {!isPublicCopartLot && userRole !== 'customer' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{assignmentTitle}</Text>
              <View style={styles.profileGrid}>
                <ProfileItem icon="car-outline" label="Vehicle ID" value={vehicle.id} />
                <ProfileItem icon="business-outline" label="Dealer ID" value={vehicle.dealerId} />
                <ProfileItem
                  icon="person-outline"
                  label="Assigned Broker"
                  value={vehicle.brokerId}
                />
                <ProfileItem
                  icon="people-outline"
                  label="Assigned Customer"
                  value={vehicle.customerId}
                />
              </View>
            </View>
          )}

          {!isPublicCopartLot && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Auction Activity</Text>
              {bids.length === 0 ? (
                <Text style={styles.supportingText}>
                  No auction activity is attached to this record yet.
                </Text>
              ) : (
                <View style={styles.activityList}>
                  {bids.map((bid: any) => (
                    <View key={bid.id} style={styles.activityCard}>
                      <View style={styles.activityTopRow}>
                        <Text style={styles.activityAmount}>{usd.format(Number(bid.amount))}</Text>
                        <Text style={styles.activityStatus}>{formatStatusLabel(bid.status)}</Text>
                      </View>
                      <Text style={styles.activityMeta}>
                        {userRole === 'customer' ? 'Handled By' : 'Broker'}:{' '}
                        {bid.broker?.user?.name ?? bid.broker?.id ?? '—'}
                      </Text>
                      {userRole !== 'customer' ? (
                        <Text style={styles.activityMeta}>
                          Customer: {bid.customer?.user?.name ?? bid.customer?.id ?? '—'}
                        </Text>
                      ) : null}
                      <Text style={styles.activityTime}>
                        {new Date(bid.createdAt).toLocaleString('en-US')}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>

        <Modal
          visible={brokerPickerVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setBrokerPickerVisible(false)}
        >
          <View style={styles.brokerModalBackdrop}>
            <View style={styles.brokerModal}>
              <Text style={styles.cardTitle}>Choose Broker</Text>
              <ScrollView style={styles.brokerModalList}>
                {brokerOptions.map((broker) => (
                  <TouchableOpacity
                    key={broker.id}
                    style={styles.brokerOption}
                    onPress={() => {
                      setSelectedBrokerId(broker.id);
                      setBrokerPickerVisible(false);
                      setPreBidFeedback(null);
                    }}
                  >
                    <Text style={styles.brokerOptionText}>{broker.user.name}</Text>
                    {selectedBrokerId === broker.id ? (
                      <Ionicons name="checkmark" size={20} color={Colors.highlightSoft} />
                    ) : null}
                  </TouchableOpacity>
                ))}
                {brokerOptions.length === 0 ? (
                  <Text style={styles.supportingText}>No eligible brokers are available.</Text>
                ) : null}
              </ScrollView>
              <TouchableOpacity
                style={styles.secondaryButton}
                onPress={() => setBrokerPickerVisible(false)}
              >
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </ScrollView>

      {/* Copart-Style Sticky Bottom Pre-Bid Bar */}
      {showPreBidCard ? (
        <View style={[styles.stickyBidBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.stickyBidInputWrap}>
            <Text style={styles.stickyDollar}>$</Text>
            <TextInput
              style={styles.stickyBidInput}
              placeholder="Max bid"
              placeholderTextColor={Colors.textMuted}
              keyboardType="numeric"
              value={preBidAmount}
              onChangeText={(value) => {
                setPreBidAmount(value);
                setPreBidFeedback(null);
              }}
            />
          </View>
          <TouchableOpacity
            style={[styles.stickyBidBtn, submittingPreBid && { opacity: 0.6 }]}
            disabled={submittingPreBid}
            onPress={() => void submitPreBid()}
          >
            <Ionicons name="flash" size={16} color={Colors.slate} />
            <Text style={styles.stickyBidBtnText}>
              {submittingPreBid ? 'Sending...' : isCustomer ? 'Request Bid' : 'Place Pre-Bid'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.prototype.pressableActiveKeys | string;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.metricCard}>
      <Ionicons
        name={icon as any}
        size={18}
        color={Colors.highlightSoft}
        style={styles.metricIcon}
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Text style={styles.metricValue}>{value}</Text>
      </View>
    </View>
  );
}

function LedgerItem({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.ledgerRow}>
      <Text style={styles.ledgerLabel}>{label}</Text>
      <Text style={[styles.ledgerValue, accent ? styles.ledgerValueAccent : null]}>{value}</Text>
    </View>
  );
}

function ProfileItem({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string | null | undefined;
}) {
  return (
    <View style={styles.profileRow}>
      <View style={styles.profileLabelContainer}>
        <Ionicons
          name={icon as any}
          size={16}
          color={Colors.textSecondary}
          style={{ marginRight: 8 }}
        />
        <Text style={styles.profileLabel}>{label}</Text>
      </View>
      <Text style={styles.profileValue}>{value || '—'}</Text>
    </View>
  );
}

function StatusChip({ status }: { status: string }) {
  const chipTone =
    status === 'paid'
      ? styles.statusChipSuccess
      : status === 'overdue'
        ? styles.statusChipDanger
        : status === 'partially_paid'
          ? styles.statusChipHighlight
          : status === 'issued'
            ? styles.statusChipWarning
            : styles.statusChipMuted;

  return (
    <View style={[styles.statusChip, chipTone]}>
      <Text style={styles.statusChipText}>{formatStatusLabel(status)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  contentContainer: {
    paddingBottom: 48,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 20,
  },
  image: {
    width: '100%',
    height: 300,
    backgroundColor: Colors.surfaceRaised,
  },
  carouselContainer: {
    width: '100%',
    height: 300,
    backgroundColor: Colors.surfaceRaised,
    position: 'relative',
  },
  carouselImage: {
    height: 300,
    resizeMode: 'cover',
  },
  paginationContainer: {
    position: 'absolute',
    bottom: 12,
    right: 12,
  },
  paginationBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  paginationText: {
    color: Colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  modalBackground: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseButton: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  fullscreenImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  detailsContainer: {
    padding: 20,
    gap: 16,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricCard: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    width: '48.5%',
    gap: 8,
    ...Shadows.sm,
  },
  metricIcon: {
    marginRight: 2,
  },
  metricLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  metricValue: {
    ...Typography.h5,
    color: Colors.slate,
    marginTop: 2,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    ...Shadows.md,
  },
  cardTitle: {
    ...Typography.h4,
    color: Colors.slate,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingBottom: 8,
    marginBottom: 4,
  },
  ledgerGrid: {
    gap: 10,
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  ledgerLabel: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  ledgerValue: {
    ...Typography.h5,
    fontSize: 15,
    color: Colors.slate,
  },
  ledgerValueAccent: {
    color: Colors.highlightSoft,
  },
  billingCard: {
    marginTop: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 12,
  },
  billingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  billingHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  billingTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.slate,
  },
  profileGrid: {
    gap: 0,
  },
  profileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border + '33', // 20% opacity border
  },
  profileLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileLabel: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  profileValue: {
    ...Typography.label,
    fontSize: 14,
    color: Colors.slate,
    fontWeight: '600',
    textAlign: 'right',
  },
  notesText: {
    fontSize: 14,
    lineHeight: 22,
    color: Colors.textSecondary,
  },
  supportingText: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 4,
  },
  detailRowContent: {
    flex: 1,
    gap: 2,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.slate,
  },
  detailValue: {
    fontSize: 12,
    lineHeight: 18,
    color: Colors.textSecondary,
  },
  activityList: {
    gap: 10,
  },
  activityCard: {
    borderRadius: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    padding: 14,
    gap: 6,
  },
  activityTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  activityAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.slate,
  },
  activityStatus: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.highlightSoft,
  },
  activityMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  activityTime: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  secondaryButton: {
    borderRadius: Spacing.cardRadiusSm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    color: Colors.slate,
    fontSize: 14,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  preBidInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    color: Colors.slate,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  preBidFeedback: {
    fontSize: 13,
    color: Colors.danger,
  },
  brokerPickerButton: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Spacing.cardRadiusSm,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brokerPickerLabel: {
    ...Typography.eyebrow,
    color: Colors.textSecondary,
  },
  brokerPickerValue: {
    ...Typography.body,
    color: Colors.slate,
    fontWeight: '700',
    marginTop: 2,
  },
  brokerModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
  },
  brokerModal: {
    maxHeight: '70%',
    backgroundColor: Colors.card,
    borderTopLeftRadius: Spacing.cardRadius,
    borderTopRightRadius: Spacing.cardRadius,
    padding: 20,
    gap: 12,
  },
  brokerModalList: {
    maxHeight: 320,
  },
  brokerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingVertical: 14,
  },
  brokerOptionText: {
    ...Typography.body,
    color: Colors.slate,
    fontWeight: '700',
  },
  statusChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  statusChipSuccess: {
    backgroundColor: Colors.successLight,
    borderColor: Colors.successLight,
  },
  statusChipDanger: {
    backgroundColor: Colors.dangerLight,
    borderColor: Colors.dangerLight,
  },
  statusChipWarning: {
    backgroundColor: Colors.warningLight,
    borderColor: Colors.warningLight,
  },
  statusChipHighlight: {
    backgroundColor: Colors.highlightSoftLight,
    borderColor: Colors.highlightSoftLight,
  },
  statusChipMuted: {
    backgroundColor: Colors.surfaceRaised,
    borderColor: Colors.border,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.slate,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  errorText: {
    color: Colors.textSecondary,
    marginBottom: 2,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  feedbackCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: Spacing.cardRadius,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    ...Shadows.md,
  },
  feedbackIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackTitle: {
    ...Typography.h3,
    color: Colors.slate,
  },
  feedbackText: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  primaryButton: {
    backgroundColor: Colors.gold,
    borderRadius: Spacing.cardRadiusSm,
    paddingHorizontal: 18,
    paddingVertical: 14,
    minHeight: Spacing.btnH,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  primaryButtonText: {
    color: Colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
  stickyBidBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    ...Shadows.md,
  },
  stickyBidInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
  },
  stickyDollar: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.textSecondary,
    marginRight: 4,
  },
  stickyBidInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: Colors.slate,
  },
  stickyBidBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: Colors.gold,
  },
  stickyBidBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.slate,
  },
});
