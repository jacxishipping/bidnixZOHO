import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import { ScreenListSkeleton } from '@/components/LoadingSkeletons';
import MobileHeader from '@/components/MobileHeader';
import PurchaseCard from '@/components/PurchaseCard';
import ReferenceSegmentTabs from '@/components/ReferenceSegmentTabs';
import Colors from '@/constants/colors';
import { useGet } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

const PAGE_SIZE = 20;

type InvoiceRecord = {
  id: string;
  fees: number | string | null;
  total: number | string;
  status: string;
  issuedAt: string | null;
  createdAt: string;
  vehicle: {
    id: string;
    lotNumber: string;
  } | null;
};

type PaymentRecord = {
  id: string;
  amount: number | string;
  method: string | null;
  reference: string | null;
  status: string;
  receivedAt: string | null;
  createdAt: string;
  invoice: {
    id: string;
    total: number | string;
    status: string;
  };
};

function fmt(value: number) {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatStatus(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function InvoicesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const userRole = useAuthStore((state) => state.user?.role);
  const isCustomer = userRole === 'customer';
  const params = useLocalSearchParams<{ tab?: string }>();
  const [paymentTab, setPaymentTab] = useState<'unpaid' | 'history' | 'funds'>('unpaid');
  const invoicesFeed = useGet<InvoiceRecord>('/invoices/my', { pageSize: PAGE_SIZE });
  const paymentsFeed = useGet<PaymentRecord>('/payments/my', { pageSize: PAGE_SIZE });

  useEffect(() => {
    if (params.tab === 'unpaid' || params.tab === 'history' || params.tab === 'funds') {
      setPaymentTab(params.tab);
    }
  }, [params.tab]);

  const unpaidInvoices = useMemo(
    () => (invoicesFeed.data?.data ?? []).filter((invoice) => !['paid', 'cancelled'].includes(invoice.status)),
    [invoicesFeed.data],
  );

  const paymentHistory = useMemo(
    () => [...(paymentsFeed.data?.data ?? [])].sort((left, right) => new Date(right.receivedAt ?? right.createdAt).getTime() - new Date(left.receivedAt ?? left.createdAt).getTime()),
    [paymentsFeed.data],
  );

  const fundsPayments = useMemo(
    () => paymentHistory.filter((payment) => ['posted', 'pending'].includes(payment.status)),
    [paymentHistory],
  );

  const currentBalance = unpaidInvoices.reduce((sum, invoice) => sum + Number(invoice.total), 0);
  const overdueAmount = unpaidInvoices
    .filter((invoice) => invoice.status === 'overdue')
    .reduce((sum, invoice) => sum + Number(invoice.total), 0);
  const fundsTotal = fundsPayments.reduce((sum, payment) => sum + Number(payment.amount), 0);

  const invoiceCards = useMemo(
    () => unpaidInvoices.map((invoice) => ({
      id: invoice.id,
      vehicleId: invoice.vehicle?.id ?? invoice.id,
      totalCost: Number(invoice.total),
      fees: invoice.fees ?? 0,
      createdAt: invoice.createdAt,
      purchaseDate: invoice.issuedAt ?? invoice.createdAt,
      status: invoice.status,
      vehicle: invoice.vehicle ? { id: invoice.vehicle.id, lotNumber: invoice.vehicle.lotNumber } : undefined,
    })),
    [unpaidInvoices],
  );

  const activePage = paymentTab === 'unpaid' ? invoicesFeed.page : paymentsFeed.page;
  const activeTotalPages = paymentTab === 'unpaid' ? invoicesFeed.totalPages : paymentsFeed.totalPages;
  const activeRefreshing = invoicesFeed.refreshing || paymentsFeed.refreshing;
  const activeInitialLoading = paymentTab === 'unpaid' ? invoicesFeed.initialLoading : paymentsFeed.initialLoading;
  const activeError = paymentTab === 'unpaid' ? invoicesFeed.error : paymentsFeed.error;
  const activeLastUpdatedAt = paymentTab === 'unpaid'
    ? invoicesFeed.lastUpdatedAt ?? paymentsFeed.lastUpdatedAt
    : paymentsFeed.lastUpdatedAt ?? invoicesFeed.lastUpdatedAt;

  const refreshLabel = useMemo(() => {
    if (activeRefreshing) {
      return 'Refreshing post-sale billing…';
    }

    if (!activeLastUpdatedAt) {
      return 'Post-sale ledger';
    }

    return `Updated ${new Date(activeLastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }, [activeLastUpdatedAt, activeRefreshing]);

  const onRefresh = useCallback(async () => {
    await Promise.all([invoicesFeed.refresh(), paymentsFeed.refresh()]);
  }, [invoicesFeed, paymentsFeed]);

  const renderInvoiceItem = useCallback(
    ({ item }: { item: (typeof invoiceCards)[number] }) => (
      <PurchaseCard
        purchase={item}
        onPress={() => router.push(`/invoices/${item.id}`)}
      />
    ),
    [router],
  );

  const renderPaymentItem = useCallback(
    ({ item }: { item: PaymentRecord }) => (
      <TouchableOpacity style={styles.paymentCard} onPress={() => router.push(`/payments/${item.id}`)}>
        <View style={styles.paymentHeader}>
          <View>
            <Text style={styles.paymentTitle}>{formatStatus(item.status)}</Text>
            <Text style={styles.paymentMeta}>Invoice {item.invoice.id.slice(0, 8).toUpperCase()}</Text>
          </View>
          <Text style={styles.paymentAmount}>{fmt(Number(item.amount))}</Text>
        </View>
        <View style={styles.paymentRow}>
          <Text style={styles.paymentLabel}>Method</Text>
          <Text style={styles.paymentValue}>{item.method ?? 'Manual'}</Text>
        </View>
        <View style={styles.paymentRow}>
          <Text style={styles.paymentLabel}>Reference</Text>
          <Text style={styles.paymentValue}>{item.reference ?? 'No reference'}</Text>
        </View>
        <View style={styles.paymentRow}>
          <Text style={styles.paymentLabel}>Received</Text>
          <Text style={styles.paymentValue}>{new Date(item.receivedAt ?? item.createdAt).toLocaleDateString('en-US')}</Text>
        </View>
      </TouchableOpacity>
    ),
    [router],
  );

  const paymentListData = paymentTab === 'funds' ? fundsPayments : paymentHistory;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}> 
      <MobileHeader
        eyebrow={isCustomer ? 'My account' : 'Post-sale'}
        title={isCustomer ? 'Statement' : 'Purchases'}
        subtitle={isCustomer ? 'Your outstanding invoices, payment history, and account balance.' : 'Track unpaid invoices, payment history, and available funds from one mobile ledger.'}
        statusText={refreshLabel}
      />

      {/* Overdue alert banner for customers */}
      {isCustomer && overdueAmount > 0 ? (
        <TouchableOpacity style={styles.overdueAlert} onPress={() => setPaymentTab('unpaid')}>
          <Ionicons name="warning-outline" size={16} color={Colors.danger} />
          <Text style={styles.overdueAlertText}>{fmt(overdueAmount)} overdue — tap to review</Text>
          <Ionicons name="chevron-forward" size={14} color={Colors.danger} />
        </TouchableOpacity>
      ) : null}

      {/* Net position card — customers only */}
      {isCustomer ? (
        <View style={styles.netPositionCard}>
          <Text style={styles.netPositionTitle}>Your Account Position</Text>
          <View style={styles.netPositionRow}>
            <View style={styles.netPositionItem}>
              <Text style={styles.netPositionLabel}>Total Owed</Text>
              <Text style={[styles.netPositionValue, currentBalance > 0 && styles.netPositionValueDanger]}>
                {fmt(currentBalance)}
              </Text>
            </View>
            <View style={styles.netPositionDivider} />
            <View style={styles.netPositionItem}>
              <Text style={styles.netPositionLabel}>Available Funds</Text>
              <Text style={[styles.netPositionValue, fundsTotal > 0 && styles.netPositionValueSuccess]}>
                {fmt(fundsTotal)}
              </Text>
            </View>
          </View>
          {currentBalance > 0 || fundsTotal > 0 ? (
            <View style={styles.netPositionStatus}>
              {fundsTotal >= currentBalance ? (
                <Text style={styles.netPositionAhead}>
                  You’re ahead by {fmt(fundsTotal - currentBalance)}
                </Text>
              ) : (
                <Text style={styles.netPositionOwes}>
                  Net balance due: {fmt(currentBalance - fundsTotal)}
                </Text>
              )}
            </View>
          ) : null}
        </View>
      ) : null}

      <ReferenceSegmentTabs
        tabs={[
          { key: 'unpaid', label: 'Unpaid Invoices' },
          { key: 'history', label: 'Payment History' },
          { key: 'funds', label: 'Deposits &\nFunds' },
        ]}
        activeKey={paymentTab}
        onChange={(key) => setPaymentTab(key as 'unpaid' | 'history' | 'funds')}
      />

      {paymentTab !== 'history' ? (
        <View style={styles.balanceCard}>
          <View style={styles.balanceGrid}>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>{paymentTab === 'funds' ? 'Available Funds' : 'Current Balance'}</Text>
              <Text style={styles.balanceValue}>{paymentTab === 'funds' ? fmt(fundsTotal) : fmt(currentBalance)}</Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>{paymentTab === 'funds' ? 'Recent Deposits' : 'Overdue Amount'}</Text>
              <Text style={styles.balanceValue}>{paymentTab === 'funds' ? fmt(fundsTotal) : fmt(overdueAmount)}</Text>
            </View>
          </View>
          <Text style={styles.buyingPower}>Tracked invoices: {invoicesFeed.data?.total ?? 0}</Text>
          <TouchableOpacity style={styles.primaryActionButton}>
            <Text style={styles.primaryActionButtonText}>{paymentTab === 'funds' ? 'Review Deposits' : 'Review Outstanding Invoices'}</Text>
          </TouchableOpacity>
          {paymentTab === 'unpaid' ? <Text style={styles.defaultPaymentText}>Payments sync from the finance ledger.</Text> : null}
        </View>
      ) : null}

      {paymentTab === 'funds' ? (
        <View style={styles.secondaryBalanceCard}>
          <Text style={styles.balanceLabel}>Posted and pending payment records</Text>
          <Text style={styles.balanceValue}>{fmt(fundsTotal)}</Text>
        </View>
      ) : null}

      {activeInitialLoading ? (
        <ScreenListSkeleton variant="purchase" count={4} />
      ) : activeError ? (
        <EmptyState icon="alert-circle-outline" message="Failed to load billing data." subtitle="Pull to retry once the backend is reachable again." onRetry={onRefresh} />
      ) : paymentTab === 'unpaid' ? (
        <FlatList
          data={invoiceCards}
          keyExtractor={(item) => item.id}
          renderItem={renderInvoiceItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon="receipt-outline" message="No unpaid invoices found" subtitle="Outstanding invoices will appear here once they are issued." />}
          refreshControl={<RefreshControl refreshing={activeRefreshing} onRefresh={() => { void onRefresh(); }} tintColor={Colors.brandBlueLight} />}
          ListFooterComponent={
            activeTotalPages > 1 ? (
              <View style={styles.pagination}>
                <TouchableOpacity onPress={invoicesFeed.prevPage} disabled={activePage <= 1} style={[styles.pageBtn, activePage <= 1 && styles.pageBtnDisabled]}>
                  <Ionicons name="chevron-back" size={18} color={activePage <= 1 ? Colors.textMuted : Colors.textPrimary} />
                  <Text style={styles.pageFooterAction}>Previous</Text>
                </TouchableOpacity>
                <Text style={styles.pageFooterAction}>Page {activePage} of {activeTotalPages}</Text>
                <TouchableOpacity onPress={invoicesFeed.nextPage} disabled={activePage >= activeTotalPages} style={[styles.pageBtn, activePage >= activeTotalPages && styles.pageBtnDisabled]}>
                  <Text style={styles.pageFooterAction}>Next</Text>
                  <Ionicons name="chevron-forward" size={18} color={activePage >= activeTotalPages ? Colors.textMuted : Colors.textPrimary} />
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      ) : (
        <FlatList
          data={paymentListData}
          keyExtractor={(item) => item.id}
          renderItem={renderPaymentItem}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon="card-outline" message="No payments found" subtitle="Recorded payments and deposit movements will appear here." />}
          refreshControl={<RefreshControl refreshing={activeRefreshing} onRefresh={() => { void onRefresh(); }} tintColor={Colors.brandBlueLight} />}
          ListFooterComponent={
            activeTotalPages > 1 ? (
              <View style={styles.pagination}>
                <TouchableOpacity onPress={paymentsFeed.prevPage} disabled={activePage <= 1} style={[styles.pageBtn, activePage <= 1 && styles.pageBtnDisabled]}>
                  <Ionicons name="chevron-back" size={18} color={activePage <= 1 ? Colors.textMuted : Colors.textPrimary} />
                  <Text style={styles.pageFooterAction}>Previous</Text>
                </TouchableOpacity>
                <Text style={styles.pageFooterAction}>Page {activePage} of {activeTotalPages}</Text>
                <TouchableOpacity onPress={paymentsFeed.nextPage} disabled={activePage >= activeTotalPages} style={[styles.pageBtn, activePage >= activeTotalPages && styles.pageBtnDisabled]}>
                  <Text style={styles.pageFooterAction}>Next</Text>
                  <Ionicons name="chevron-forward" size={18} color={activePage >= activeTotalPages ? Colors.textMuted : Colors.textPrimary} />
                </TouchableOpacity>
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  balanceCard: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  balanceGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
  },
  balanceItem: {
    flex: 1,
    gap: 2,
  },
  balanceLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  balanceValue: {
    fontSize: 22,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  buyingPower: {
    fontSize: 13,
    color: Colors.highlightSoft,
    fontWeight: '700',
  },
  primaryActionButton: {
    backgroundColor: Colors.textPrimary,
    borderRadius: 14,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionButtonText: {
    fontSize: 15,
    color: Colors.textInverse,
    fontWeight: '700',
  },
  defaultPaymentText: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
    fontWeight: '600',
  },
  secondaryBalanceCard: {
    marginHorizontal: 16,
    marginTop: 10,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    gap: 4,
  },
  list: {
    paddingBottom: 100,
    gap: 0,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageBtnDisabled: {
    opacity: 0.4,
  },
  pageFooterAction: {
    fontSize: 14,
    color: Colors.textPrimary,
  },
  paymentCard: {
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    padding: 16,
    gap: 10,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  paymentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    alignItems: 'flex-start',
  },
  paymentTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  paymentMeta: {
    marginTop: 4,
    fontSize: 12,
    color: Colors.textMuted,
  },
  paymentAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  paymentLabel: {
    fontSize: 12,
    color: Colors.textMuted,
  },
  paymentValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    color: Colors.textPrimary,
  },
  overdueAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Colors.dangerLight,
    borderWidth: 1,
    borderColor: 'rgba(255,69,58,0.3)',
  },
  overdueAlertText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.danger,
  },
  netPositionCard: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  netPositionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  netPositionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  netPositionItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  netPositionLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    fontWeight: '600',
  },
  netPositionValue: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  netPositionValueDanger: {
    color: Colors.danger,
  },
  netPositionValueSuccess: {
    color: Colors.success,
  },
  netPositionDivider: {
    width: 1,
    height: 40,
    backgroundColor: Colors.border,
  },
  netPositionStatus: {
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    alignItems: 'center',
  },
  netPositionAhead: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.success,
  },
  netPositionOwes: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.danger,
  },
});
