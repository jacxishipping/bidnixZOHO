'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Trash2,
  UserPen,
  Users,
} from 'lucide-react';
import { useDebounce } from '@/hooks/useDebounce';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, patch, post } from '@/lib/api';
import { FilterSelect } from '@/components/shared/filter-select';
import { getTotalPages } from '@/lib/pagination';
import type {
  CreateCustomerPayload as CustomerPayload,
  CustomerProfile,
  DealerOption,
  PaginatedResponse,
  UpdateCustomerPayload,
} from '@/shared/types';
import { useAuthStore } from '@/store/auth-store';

const DEFAULT_PAGE_SIZE = 8;

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export default function CustomersPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const searchParams = useSearchParams();
  const isDealerView = userRole === 'dealer';
  const isBrokerView = userRole === 'broker';
  const canManageCustomers = isBrokerView;
  const globalSearchQuery = searchParams.get('search') ?? '';
  const [searchQuery, setSearchQuery] = useState(globalSearchQuery);
  const [dealerIdFilter, setDealerIdFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const offset = (currentPage - 1) * pageSize;
  const params = new URLSearchParams({
    limit: String(pageSize),
    offset: String(offset),
  });

  const debouncedSearch = useDebounce(searchQuery);

  if (debouncedSearch.trim()) {
    params.set('search', debouncedSearch.trim());
  }

  if (dealerIdFilter.trim()) {
    params.set('dealerId', dealerIdFilter.trim());
  }

  const { data, loading, error } = useGet<PaginatedResponse<CustomerProfile>>(
    `/customers?${params.toString()}`,
  );
  const { data: dealersData } = useGet<PaginatedResponse<DealerOption>>(
    '/dealers?limit=100&offset=0',
  );
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [formState, setFormState] = useState<CustomerPayload>({
    name: '',
    email: '',
    password: '',
    dealerId: '',
  });
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedCustomerCode, setCopiedCustomerCode] = useState<string | null>(null);
  const [serverTotal, setServerTotal] = useState(0);

  useEffect(() => {
    setSearchQuery(globalSearchQuery);
    setCurrentPage(1);
  }, [globalSearchQuery]);

  useEffect(() => {
    if (data) {
      setCustomers(data.data);
      setServerTotal(data.total);
    }
  }, [data]);

  const resetForm = () => {
    setFormState({ name: '', email: '', password: '', dealerId: '' });
    setEditingCustomer(null);
  };

  const onSaveCustomer = async () => {
    setSaving(true);

    try {
      if (editingCustomer) {
        const updated = await patch<CustomerProfile, UpdateCustomerPayload>(
          `/customers/${editingCustomer.id}`,
          {
            dealerId: formState.dealerId,
          },
        );
        setCustomers((prev) =>
          prev.map((customer) => (customer.id === updated.id ? updated : customer)),
        );
        showToast({
          title: 'Customer updated',
          description: 'Customer profile updated successfully.',
          variant: 'success',
        });
      } else {
        const created = await post<CustomerProfile, CustomerPayload>('/customers', formState);
        setCustomers((prev) => [created, ...prev]);
        setServerTotal((prev) => prev + 1);
        showToast({
          title: 'Customer created',
          description: `Customer code: ${created.customerCode ?? 'unavailable'}. Share this for customer login.`,
          variant: 'success',
        });
      }

      resetForm();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save customer.';
      showToast({ title: 'Save failed', description: message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const onEditCustomer = (customer: CustomerProfile) => {
    setEditingCustomer(customer);
    setFormState({
      name: customer.user.name,
      email: customer.user.email,
      password: '',
      dealerId: customer.dealer.id,
    });
  };

  const onDeleteCustomer = async (customerId: string) => {
    setDeletingId(customerId);

    try {
      await deleteRequest<{ message: string }>(`/customers/${customerId}`);
      setCustomers((prev) => prev.filter((customer) => customer.id !== customerId));
      setServerTotal((prev) => prev - 1);
      showToast({
        title: 'Customer deleted',
        description: 'Customer profile removed successfully.',
        variant: 'success',
      });
    } catch (deleteError) {
      const message =
        deleteError instanceof Error ? deleteError.message : 'Unable to delete customer.';
      showToast({ title: 'Delete failed', description: message, variant: 'error' });
    } finally {
      setDeletingId(null);
    }
  };

  const onCopyCustomerCode = async (customerCode: string) => {
    try {
      await navigator.clipboard.writeText(customerCode);
      setCopiedCustomerCode(customerCode);
      setTimeout(() => {
        setCopiedCustomerCode((current) => (current === customerCode ? null : current));
      }, 2000);
      showToast({
        title: 'Code copied',
        description: `Customer code ${customerCode} copied to clipboard.`,
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Copy failed',
        description: 'Unable to copy customer code. Please copy manually.',
        variant: 'error',
      });
    }
  };

  const totalCustomers = serverTotal;
  const totalVehicles = customers.reduce(
    (sum, customer) => sum + customer.history.totalVehicles,
    0,
  );
  const totalPurchases = customers.reduce(
    (sum, customer) => sum + customer.history.totalPurchases,
    0,
  );
  const totalPages = getTotalPages(serverTotal, pageSize);
  const dealerOptions = dealersData?.data ?? [];
  const pageTitle = isBrokerView ? 'My Customers' : 'Customer Directory';
  const pageDescription = isBrokerView
    ? 'Manage the customers assigned to your brokerage, share access codes, and review purchase history.'
    : 'Review the customers assigned to your dealerships and track their purchase history.';
  const customerCountLabel = isBrokerView ? 'Managed Customers' : 'Visible Customers';
  const vehicleCountLabel = isBrokerView ? 'Customer Vehicles' : 'Visible Vehicles';
  const purchaseCountLabel = isBrokerView ? 'Customer Purchases' : 'Visible Purchases';
  const searchPlaceholder = isBrokerView
    ? 'Search by code, customer name, or email'
    : 'Search by code, customer name, email, or dealer';
  const showDealerFilter = isDealerView && dealerOptions.length > 1;
  const visibleColumns = canManageCustomers
    ? [
        'Name',
        'Access code',
        'Email',
        'Dealer',
        'Total vehicles',
        'Total purchases',
        'Spent',
        'Profile',
        'Actions',
      ]
    : [
        'Name',
        'Access code',
        'Email',
        'Dealer',
        'Total vehicles',
        'Total purchases',
        'Spent',
        'Profile',
      ];

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={6} />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load customers" message={error} />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader title={pageTitle} description={pageDescription} />

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="flex items-center justify-between p-5">
            <div>
              <p className="text-sm text-textSecondary">{customerCountLabel}</p>
              <p className="text-2xl font-semibold">{totalCustomers}</p>
            </div>
            <Users size={18} className="text-gold" />
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">{vehicleCountLabel}</p>
            <p className="text-2xl font-semibold">{totalVehicles}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">{purchaseCountLabel}</p>
            <p className="text-2xl font-semibold">{totalPurchases}</p>
          </Card>
        </div>

        {canManageCustomers ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {!editingCustomer ? (
                <Input
                  placeholder="Customer name"
                  value={formState.name}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, name: event.target.value }))
                  }
                />
              ) : null}
              {!editingCustomer ? (
                <Input
                  type="email"
                  placeholder="Customer email"
                  value={formState.email}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, email: event.target.value }))
                  }
                />
              ) : null}
              {!editingCustomer ? (
                <Input
                  type="password"
                  placeholder="Temporary password"
                  value={formState.password}
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, password: event.target.value }))
                  }
                />
              ) : null}
              <FilterSelect
                label="Customer dealer"
                value={formState.dealerId}
                onChange={(event) =>
                  setFormState((prev) => ({ ...prev, dealerId: event.target.value }))
                }
              >
                <option value="">Select dealer</option>
                {dealerOptions.map((dealer) => (
                  <option key={dealer.id} value={dealer.id}>
                    {dealer.name}
                  </option>
                ))}
              </FilterSelect>
              <Button
                disabled={
                  saving ||
                  !formState.dealerId ||
                  (!editingCustomer &&
                    (!formState.name || !formState.email || formState.password.length < 8))
                }
                onClick={() => void onSaveCustomer()}
              >
                {editingCustomer ? 'Update Customer' : 'Create Customer'}
              </Button>
              {editingCustomer ? (
                <Button variant="outline" onClick={resetForm} disabled={saving}>
                  Cancel Edit
                </Button>
              ) : null}
            </div>
          </Card>
        ) : null}

        <Card className="space-y-4 p-4 sm:p-6">
          <Input
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setCurrentPage(1);
            }}
            className="w-full md:max-w-md"
          />

          {showDealerFilter ? (
            <FilterSelect
              label="Dealership"
              value={dealerIdFilter}
              onChange={(event) => {
                setDealerIdFilter(event.target.value);
                setCurrentPage(1);
              }}
              className="w-full md:max-w-md"
            >
              <option value="">All dealerships</option>
              {dealerOptions.map((dealer) => (
                <option key={dealer.id} value={dealer.id}>
                  {dealer.name}
                </option>
              ))}
            </FilterSelect>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-sm">
              <caption className="sr-only">Customer directory table</caption>
              <thead>
                <tr>
                  {visibleColumns.map((column) => (
                    <th
                      key={column}
                      className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {customers.length === 0 ? (
                  <tr>
                    <td
                      className="px-3 py-6 text-center text-textSecondary"
                      colSpan={visibleColumns.length}
                    >
                      {userRole === 'customer'
                        ? 'Your customer profile is not available yet.'
                        : 'No customers found for the current search.'}
                    </td>
                  </tr>
                ) : (
                  customers.map((customer) => (
                    <tr key={customer.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {customer.user.name}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        {customer.customerCode ? (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-textPrimary">
                              {customer.customerCode}
                            </span>
                            <Button
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              aria-label={`Copy access code for ${customer.user.name}`}
                              onClick={() =>
                                void onCopyCustomerCode(customer.customerCode as string)
                              }
                              title={
                                copiedCustomerCode === customer.customerCode
                                  ? 'Copied'
                                  : 'Copy access code'
                              }
                            >
                              {copiedCustomerCode === customer.customerCode ? (
                                <Check size={14} />
                              ) : (
                                <Copy size={14} />
                              )}
                            </Button>
                          </div>
                        ) : (
                          <span className="text-textSecondary">Unavailable</span>
                        )}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {customer.user.email}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {customer.dealer.name}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textPrimary">
                        {customer.history.totalVehicles}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textPrimary">
                        {customer.history.totalPurchases}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textPrimary">
                        {usd.format(customer.history.totalSpent)}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-right">
                        <Link
                          href={`/customers/${customer.id}`}
                          className="inline-flex items-center gap-1 text-sm font-medium text-gold"
                        >
                          View details
                          <ArrowRight size={14} />
                        </Link>
                      </td>
                      {canManageCustomers ? (
                        <td className="border-b border-border px-3 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0"
                              aria-label={`Edit ${customer.user.name}`}
                              onClick={() => onEditCustomer(customer)}
                            >
                              <UserPen size={15} />
                            </Button>
                            <Button
                              variant="ghost"
                              className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                              aria-label={`Delete ${customer.user.name}`}
                              onClick={() => void onDeleteCustomer(customer.id)}
                              disabled={deletingId === customer.id}
                            >
                              <Trash2 size={15} />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-textSecondary">
            Showing {offset + (customers.length ? 1 : 0)}-{offset + customers.length} of{' '}
            {serverTotal}
          </p>
          <div className="flex items-center gap-2">
            <FilterSelect
              label="Rows per page"
              value={String(pageSize)}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setCurrentPage(1);
              }}
              className="w-28"
            >
              {[5, 10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </FilterSelect>
            <Button
              variant="outline"
              className="h-9 px-3"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              disabled={currentPage === 1}
            >
              <ChevronLeft size={16} />
            </Button>
            <span className="text-sm text-textSecondary">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              className="h-9 px-3"
              onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              disabled={currentPage === totalPages}
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </Card>
      </section>
    </AppShell>
  );
}
