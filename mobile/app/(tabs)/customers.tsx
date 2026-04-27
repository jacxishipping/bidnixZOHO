import { useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import EmptyState from '@/components/EmptyState';
import { ScreenLoadingState } from '@/components/LoadingState';
import MobileHeader from '@/components/MobileHeader';
import Colors from '@/constants/colors';
import { useGet, useMutation } from '@/hooks/useApi';
import { useAuthStore } from '@/store/auth-store';

type CustomerProfile = {
  id: string;
  customerCode: string | null;
  user: { id: string; name: string; email: string; role: string };
  dealer: { id: string; name: string };
  history: {
    totalVehicles: number;
    totalPurchases: number;
    totalSpent: number;
  };
};

type CreateCustomerPayload = {
  name: string;
  email: string;
  password: string;
  dealerId: string;
};

type UpdateCustomerPayload = {
  dealerId: string;
};

type DealerOption = {
  id: string;
  name: string;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function CustomerCard({
  customer,
  canManage,
  isEditing,
  deleting,
  onEdit,
  onDelete,
}: {
  customer: CustomerProfile;
  canManage: boolean;
  isEditing: boolean;
  deleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.customerCard}>
      <View style={styles.customerHeader}>
        <View style={styles.customerHeaderCopy}>
          <Text style={styles.customerName}>{customer.user.name}</Text>
          <Text style={styles.customerMeta}>{customer.user.email}</Text>
          <Text style={styles.customerMeta}>{customer.dealer.name}</Text>
        </View>
        <View style={styles.codePill}>
          <Text style={styles.codePillLabel}>{customer.customerCode ?? 'No code'}</Text>
        </View>
      </View>

      <View style={styles.historyGrid}>
        <MetricCard label="Vehicles" value={String(customer.history.totalVehicles)} />
        <MetricCard label="Purchases" value={String(customer.history.totalPurchases)} />
        <MetricCard label="Spent" value={usd.format(customer.history.totalSpent)} />
      </View>

      {canManage ? (
        <View style={styles.rowActions}>
          <TouchableOpacity style={[styles.secondaryButton, isEditing ? styles.secondaryButtonActive : null]} onPress={onEdit}>
            <Text style={styles.secondaryButtonText}>{isEditing ? 'Editing' : 'Reassign'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secondaryButton, styles.dangerButton, deleting ? styles.disabledButton : null]} disabled={deleting} onPress={onDelete}>
            <Text style={styles.dangerButtonText}>{deleting ? 'Removing…' : 'Delete'}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

export default function CustomersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const isBroker = user?.role === 'broker';
  const isDealer = user?.role === 'dealer';
  const canManage = isBroker;
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDealerId, setSelectedDealerId] = useState('');
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [formState, setFormState] = useState<CreateCustomerPayload>({ name: '', email: '', password: '', dealerId: '' });

  const customersFeed = useGet<CustomerProfile>('/customers', {
    pageSize: 100,
    params: {
      search: searchQuery.trim() || undefined,
      dealerId: selectedDealerId || undefined,
    },
  });
  const dealersFeed = useGet<DealerOption>('/dealers', { pageSize: 100 });
  const createCustomer = useMutation<CustomerProfile, CreateCustomerPayload>('post', '/customers');
  const updateCustomer = useMutation<CustomerProfile, UpdateCustomerPayload>('patch', '/customers');
  const deleteCustomer = useMutation<{ message: string }, never>('delete', '/customers');

  const customers = customersFeed.data?.data ?? [];
  const dealerOptions = dealersFeed.data?.data ?? [];
  const visibleDealerOptions = dealerOptions.length > 0 ? dealerOptions : editingCustomerId && formState.dealerId ? [{ id: formState.dealerId, name: 'Selected dealer' }] : [];
  const totals = useMemo(() => {
    return customers.reduce(
      (summary, customer) => ({
        vehicles: summary.vehicles + customer.history.totalVehicles,
        purchases: summary.purchases + customer.history.totalPurchases,
        spent: summary.spent + customer.history.totalSpent,
      }),
      { vehicles: 0, purchases: 0, spent: 0 },
    );
  }, [customers]);

  const selectedCustomer = editingCustomerId ? customers.find((customer) => customer.id === editingCustomerId) ?? null : null;

  const resetForm = () => {
    setEditingCustomerId(null);
    setFormState({ name: '', email: '', password: '', dealerId: '' });
  };

  const onSaveCustomer = async () => {
    if (!canManage) {
      return;
    }

    if (editingCustomerId) {
      if (!formState.dealerId) {
        Alert.alert('Dealer required', 'Choose the dealer workspace that should own this customer.');
        return;
      }

      try {
        await updateCustomer.mutate({ dealerId: formState.dealerId }, editingCustomerId);
        Alert.alert('Customer updated', 'Customer assignment was updated successfully.');
        resetForm();
        await customersFeed.refresh();
      } catch (error) {
        Alert.alert('Update failed', error instanceof Error ? error.message : 'Customer update failed.');
      }

      return;
    }

    if (!formState.name || !formState.email || formState.password.length < 8 || !formState.dealerId) {
      Alert.alert('Incomplete form', 'Name, email, dealer, and a password with at least 8 characters are required.');
      return;
    }

    try {
      const created = await createCustomer.mutate(formState);
      Alert.alert('Customer created', `Customer code ${created.customerCode ?? 'pending'} is ready to share.`);
      resetForm();
      await customersFeed.refresh();
    } catch (error) {
      Alert.alert('Create failed', error instanceof Error ? error.message : 'Customer creation failed.');
    }
  };

  const onEditCustomer = (customer: CustomerProfile) => {
    setEditingCustomerId(customer.id);
    setFormState({
      name: customer.user.name,
      email: customer.user.email,
      password: '',
      dealerId: customer.dealer.id,
    });
  };

  const onDeleteCustomer = (customer: CustomerProfile) => {
    Alert.alert('Delete customer', `Remove ${customer.user.name} from this workspace?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteCustomer.mutate(undefined, customer.id);
              if (editingCustomerId === customer.id) {
                resetForm();
              }
              Alert.alert('Customer deleted', 'The customer profile was removed successfully.');
              await customersFeed.refresh();
            } catch (error) {
              Alert.alert('Delete failed', error instanceof Error ? error.message : 'Customer deletion failed.');
            }
          })();
        },
      },
    ]);
  };

  if (!isBroker && !isDealer) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}> 
        <Stack.Screen options={{ title: 'Customers' }} />
        <MobileHeader title="Customers" subtitle="Dealer and broker customer management only." backLabel="Back" onBackPress={() => router.back()} />
        <EmptyState icon="people-outline" message="Customers are unavailable" subtitle="This workspace only exposes customer management to dealer and broker users." />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top }]}
      refreshControl={<RefreshControl refreshing={customersFeed.refreshing || dealersFeed.refreshing} onRefresh={() => { void Promise.all([customersFeed.refresh(), dealersFeed.refresh()]); }} tintColor={Colors.highlightSoft} />}
      showsVerticalScrollIndicator={false}
    >
      <Stack.Screen options={{ title: isBroker ? 'My Customers' : 'Customer Directory' }} />

      <MobileHeader
        eyebrow={isBroker ? 'Broker workspace' : 'Dealer workspace'}
        title={isBroker ? 'My Customers' : 'Customer Directory'}
        subtitle={isBroker ? 'Create customers, reassign them to dealerships, and review purchase history.' : 'Review the customers assigned to your dealership and track their purchase history.'}
        statusText={customersFeed.refreshing ? 'Refreshing customers…' : `${customersFeed.data?.total ?? customers.length} visible customers`}
        backLabel="Back"
        onBackPress={() => router.back()}
      />

      <View style={styles.metricsRow}>
        <MetricCard label={isBroker ? 'Managed' : 'Visible'} value={String(customersFeed.data?.total ?? customers.length)} />
        <MetricCard label="Vehicles" value={String(totals.vehicles)} />
        <MetricCard label="Purchases" value={String(totals.purchases)} />
        <MetricCard label="Spent" value={usd.format(totals.spent)} />
      </View>

      {canManage ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editingCustomerId ? 'Reassign Customer' : 'Create Customer'}</Text>
          {editingCustomerId ? (
            <Text style={styles.supportingText}>Updating the dealership for {selectedCustomer?.user.name ?? 'this customer'}.</Text>
          ) : (
            <Text style={styles.supportingText}>Create a customer profile and assign it to a dealership workspace.</Text>
          )}

          {!editingCustomerId ? (
            <>
              <TextInput
                style={styles.input}
                placeholder="Customer name"
                placeholderTextColor={Colors.textMuted}
                value={formState.name}
                onChangeText={(value) => setFormState((current) => ({ ...current, name: value }))}
              />
              <TextInput
                style={styles.input}
                placeholder="Customer email"
                placeholderTextColor={Colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                value={formState.email}
                onChangeText={(value) => setFormState((current) => ({ ...current, email: value }))}
              />
              <TextInput
                style={styles.input}
                placeholder="Temporary password"
                placeholderTextColor={Colors.textMuted}
                secureTextEntry
                value={formState.password}
                onChangeText={(value) => setFormState((current) => ({ ...current, password: value }))}
              />
            </>
          ) : null}

          <Text style={styles.sectionLabel}>Dealer</Text>
          <View style={styles.chipRow}>
            {visibleDealerOptions.map((dealer) => {
              const selected = formState.dealerId === dealer.id;

              return (
                <TouchableOpacity
                  key={dealer.id}
                  style={[styles.filterChip, selected ? styles.filterChipActive : null]}
                  onPress={() => setFormState((current) => ({ ...current, dealerId: dealer.id }))}
                >
                  <Text style={[styles.filterChipText, selected ? styles.filterChipTextActive : null]}>{dealer.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.rowActions}>
            <TouchableOpacity
              style={[styles.primaryButton, (createCustomer.loading || updateCustomer.loading) ? styles.disabledButton : null]}
              disabled={createCustomer.loading || updateCustomer.loading}
              onPress={() => { void onSaveCustomer(); }}
            >
              <Text style={styles.primaryButtonText}>{editingCustomerId ? 'Save Assignment' : 'Create Customer'}</Text>
            </TouchableOpacity>
            {editingCustomerId ? (
              <TouchableOpacity style={styles.secondaryButton} onPress={resetForm}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Customer Search</Text>
        <TextInput
          style={styles.input}
          placeholder={isBroker ? 'Search by code, name, or email' : 'Search by code, name, email, or dealer'}
          placeholderTextColor={Colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />

        {dealerOptions.length > 1 ? (
          <>
            <Text style={styles.sectionLabel}>Filter by dealership</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                style={[styles.filterChip, !selectedDealerId ? styles.filterChipActive : null]}
                onPress={() => setSelectedDealerId('')}
              >
                <Text style={[styles.filterChipText, !selectedDealerId ? styles.filterChipTextActive : null]}>All dealerships</Text>
              </TouchableOpacity>
              {dealerOptions.map((dealer) => {
                const selected = selectedDealerId === dealer.id;

                return (
                  <TouchableOpacity
                    key={dealer.id}
                    style={[styles.filterChip, selected ? styles.filterChipActive : null]}
                    onPress={() => setSelectedDealerId(dealer.id)}
                  >
                    <Text style={[styles.filterChipText, selected ? styles.filterChipTextActive : null]}>{dealer.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}
      </View>

      {customersFeed.initialLoading ? (
        <ScreenLoadingState label="Loading customers…" />
      ) : customersFeed.error ? (
        <EmptyState icon="alert-circle-outline" message="Unable to load customers" subtitle={customersFeed.error} />
      ) : customers.length === 0 ? (
        <EmptyState icon="people-outline" message="No customers found" subtitle="Adjust the filters or create a new customer to populate this workspace." />
      ) : (
        <View style={styles.customerList}>
          {customers.map((customer) => (
            <CustomerCard
              key={customer.id}
              customer={customer}
              canManage={canManage}
              isEditing={editingCustomerId === customer.id}
              deleting={deleteCustomer.loading && editingCustomerId === customer.id}
              onEdit={() => onEditCustomer(customer)}
              onDelete={() => onDeleteCustomer(customer)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    paddingBottom: 48,
    gap: 14,
  },
  metricsRow: {
    paddingHorizontal: 16,
    gap: 10,
  },
  metricCard: {
    backgroundColor: Colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 4,
  },
  metricLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  metricValue: {
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '700',
  },
  card: {
    marginHorizontal: 16,
    backgroundColor: Colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  cardTitle: {
    fontSize: 18,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  supportingText: {
    fontSize: 13,
    lineHeight: 20,
    color: Colors.textSecondary,
  },
  input: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 14,
    color: Colors.textPrimary,
    fontSize: 15,
  },
  sectionLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChipActive: {
    borderColor: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
  },
  filterChipText: {
    fontSize: 13,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: Colors.highlightSoft,
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primaryButton: {
    flexGrow: 1,
    borderRadius: 14,
    backgroundColor: Colors.textPrimary,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryButtonText: {
    color: Colors.textInverse,
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryButton: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  secondaryButtonActive: {
    borderColor: Colors.highlightSoft,
    backgroundColor: Colors.highlightSoftLight,
  },
  secondaryButtonText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  dangerButton: {
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerLight,
  },
  dangerButtonText: {
    color: Colors.danger,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledButton: {
    opacity: 0.6,
  },
  customerList: {
    gap: 12,
    paddingHorizontal: 16,
  },
  customerCard: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
    padding: 16,
    gap: 12,
    shadowColor: Colors.shadowDark,
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  customerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  customerHeaderCopy: {
    flex: 1,
    gap: 4,
  },
  customerName: {
    fontSize: 17,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  customerMeta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  codePill: {
    borderRadius: 999,
    backgroundColor: Colors.highlightSoftLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.highlightSoftLight,
  },
  codePillLabel: {
    fontSize: 12,
    color: Colors.highlightSoft,
    fontWeight: '800',
  },
  historyGrid: {
    gap: 10,
  },
});