'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Trophy,
  Trash2,
  UserPen,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { useDebounce } from '@/hooks/useDebounce';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageHeader } from '@/components/shared/page-header';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, patch, post } from '@/lib/api';
import { getTotalPages } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type {
  BrokerListItem as BrokerApiItem,
  CreateBrokerPayload,
  DealerOption,
  PaginatedResponse,
  UpdateBrokerPayload,
} from '@/shared/types';

const DEFAULT_PAGE_SIZE = 8;
type BrokerTab = 'overview' | 'directory' | 'manage';

const BrokersSkeleton = () => (
  <section className="animate-pulse space-y-6">
    <div className="h-16 rounded-xl bg-card" />
    <div className="grid gap-4 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <Card key={index} className="h-28" />
      ))}
    </div>
    <Card className="h-72" />
  </section>
);

export default function BrokersPage() {
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const canManageBrokers = userRole === 'admin' || userRole === 'dealer';
  const [activeTab, setActiveTab] = useState<BrokerTab>('overview');
  const [searchQuery, setSearchQuery] = useState('');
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

  const { data, loading, error } = useGet<PaginatedResponse<BrokerApiItem>>(
    `/brokers?${params.toString()}`,
  );
  const { data: dealersData } = useGet<PaginatedResponse<DealerOption>>(
    '/dealers?limit=100&offset=0',
  );
  const [brokers, setBrokers] = useState<BrokerApiItem[]>([]);
  const [formState, setFormState] = useState<CreateBrokerPayload>({
    name: '',
    email: '',
    password: '',
    dealerId: '',
  });
  const [editingBroker, setEditingBroker] = useState<BrokerApiItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedBrokerCode, setCopiedBrokerCode] = useState<string | null>(null);
  const [serverTotal, setServerTotal] = useState(0);

  useEffect(() => {
    if (data) {
      setBrokers(data.data);
      setServerTotal(data.total);
    }
  }, [data]);

  const brokerList = brokers;
  const dealerOptions = dealersData?.data ?? [];

  const topBrokers = useMemo(() => {
    return [...brokerList]
      .sort((a, b) => b.performance.winRate - a.performance.winRate)
      .slice(0, 3);
  }, [brokerList]);

  const totalPages = getTotalPages(serverTotal, pageSize);
  const tabs = [
    { id: 'overview', label: 'Overview', icon: <Trophy size={16} /> },
    { id: 'directory', label: 'Directory', icon: <Users size={16} />, count: serverTotal },
    ...(canManageBrokers
      ? [
          {
            id: 'manage',
            label: editingBroker ? 'Edit Broker' : 'Add Broker',
            icon: <Plus size={16} />,
          },
        ]
      : []),
  ] as const;

  const resetForm = () => {
    setFormState({ name: '', email: '', password: '', dealerId: '' });
    setEditingBroker(null);
  };

  const onSaveBroker = async () => {
    setSaving(true);

    try {
      if (editingBroker) {
        const updated = await patch<BrokerApiItem, UpdateBrokerPayload>(
          `/brokers/${editingBroker.id}`,
          {
            dealerId: formState.dealerId,
          },
        );
        setBrokers((prev) => prev.map((broker) => (broker.id === updated.id ? updated : broker)));
        showToast({
          title: 'Broker updated',
          description: 'Broker profile updated successfully.',
          variant: 'success',
        });
      } else {
        const created = await post<BrokerApiItem, CreateBrokerPayload>('/brokers', formState);
        setBrokers((prev) => [created, ...prev]);
        setServerTotal((prev) => prev + 1);
        showToast({
          title: 'Broker created',
          description: `Broker code: ${created.brokerCode}. Share this for broker login.`,
          variant: 'success',
        });
      }

      resetForm();
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save broker.';
      showToast({ title: 'Save failed', description: message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const onEditBroker = (broker: BrokerApiItem) => {
    setActiveTab('manage');
    setEditingBroker(broker);
    setFormState({
      name: broker.user.name,
      email: broker.user.email,
      password: '',
      dealerId: broker.dealerId,
    });
  };

  const onDeleteBroker = async (brokerId: string) => {
    setDeletingId(brokerId);

    try {
      await deleteRequest<{ message: string }>(`/brokers/${brokerId}`);
      setBrokers((prev) => prev.filter((broker) => broker.id !== brokerId));
      setServerTotal((prev) => prev - 1);
      showToast({
        title: 'Broker deleted',
        description: 'Broker profile removed successfully.',
        variant: 'success',
      });
    } catch (deleteError) {
      const message =
        deleteError instanceof Error ? deleteError.message : 'Unable to delete broker.';
      showToast({ title: 'Delete failed', description: message, variant: 'error' });
    } finally {
      setDeletingId(null);
    }
  };

  const onCopyBrokerCode = async (brokerCode: string) => {
    try {
      await navigator.clipboard.writeText(brokerCode);
      setCopiedBrokerCode(brokerCode);
      setTimeout(() => {
        setCopiedBrokerCode((current) => (current === brokerCode ? null : current));
      }, 2000);
      showToast({
        title: 'Code copied',
        description: `Broker code ${brokerCode} copied to clipboard.`,
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Copy failed',
        description: 'Unable to copy broker code. Please copy manually.',
        variant: 'error',
      });
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={canManageBrokers ? 'Brokers Management' : 'Broker Directory'}
          description={
            canManageBrokers
              ? 'Track broker performance, dealer alignment, and bidding outcomes.'
              : 'View broker performance within your assigned dealer scope.'
          }
        />

        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={(tab) => setActiveTab(tab as BrokerTab)}
          ariaLabel="Broker workspace views"
        />

        {loading ? <BrokersSkeleton /> : null}

        {!loading && error ? (
          <Card className="space-y-4 p-6">
            <h2 className="text-lg font-semibold">Unable to load brokers</h2>
            <p className="text-sm text-textSecondary">{error}</p>
            <Button onClick={() => window.location.reload()} className="w-fit">
              Retry
            </Button>
          </Card>
        ) : null}

        {!loading && !error ? (
          <>
            {activeTab === 'overview' ? (
              <div className="grid gap-4 lg:grid-cols-3">
                {topBrokers.length > 0 ? (
                  topBrokers.map((broker, index) => (
                    <Card key={broker.id} className="flex items-start gap-3 p-4 sm:p-5">
                      <div className="rounded-lg bg-gold/10 p-2 text-gold">
                        <Trophy size={16} />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-textSecondary">
                          Top Broker #{index + 1}
                        </p>
                        <p className="text-base font-semibold">{broker.user.name}</p>
                        <p className="text-sm text-textSecondary">{broker.dealer.name}</p>
                        <p className="text-sm text-textPrimary">
                          {broker.performance.totalBids} bids ·{' '}
                          <span className="text-gold">{broker.performance.winRate}% win rate</span>
                        </p>
                      </div>
                    </Card>
                  ))
                ) : (
                  <Card className="lg:col-span-3">
                    <p className="text-sm text-textSecondary">
                      No broker performance data is available yet.
                    </p>
                  </Card>
                )}
              </div>
            ) : null}

            {canManageBrokers && activeTab === 'manage' ? (
              <Card className="space-y-4 p-4 sm:p-6">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                  {!editingBroker ? (
                    <Input
                      placeholder="Broker name"
                      value={formState.name}
                      onChange={(event) =>
                        setFormState((prev) => ({ ...prev, name: event.target.value }))
                      }
                    />
                  ) : null}
                  {!editingBroker ? (
                    <Input
                      type="email"
                      placeholder="Broker email"
                      value={formState.email}
                      onChange={(event) =>
                        setFormState((prev) => ({ ...prev, email: event.target.value }))
                      }
                    />
                  ) : null}
                  {!editingBroker ? (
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
                    label="Broker dealer"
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
                      (!editingBroker &&
                        (!formState.name.trim() ||
                          !formState.email.trim() ||
                          formState.password.length < 8))
                    }
                    onClick={() => void onSaveBroker()}
                  >
                    {editingBroker ? 'Update Broker' : 'Create Broker'}
                  </Button>
                  {editingBroker ? (
                    <Button variant="outline" onClick={resetForm} disabled={saving}>
                      Cancel Edit
                    </Button>
                  ) : null}
                </div>
                {!editingBroker ? (
                  <p className="text-sm text-textSecondary">
                    Creating a broker now also creates the underlying broker user and generates the
                    8-digit mobile login code.
                  </p>
                ) : null}
              </Card>
            ) : null}

            {activeTab === 'directory' ? (
              <Card className="space-y-4 p-4 sm:p-6">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <Input
                    placeholder="Search by broker, email, code, or dealer"
                    value={searchQuery}
                    onChange={(event) => {
                      setSearchQuery(event.target.value);
                      setCurrentPage(1);
                    }}
                    className="w-full md:max-w-md"
                  />
                  <Input
                    placeholder="Filter by dealer ID"
                    value={dealerIdFilter}
                    onChange={(event) => {
                      setDealerIdFilter(event.target.value);
                      setCurrentPage(1);
                    }}
                    className="md:w-64"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-sm">
                    <caption className="sr-only">Brokers management table</caption>
                    <thead>
                      <tr>
                        {[
                          'Name',
                          'Email',
                          'Login code',
                          'Dealer',
                          'Total bids',
                          'Win rate (%)',
                          'Actions',
                        ].map((column) => (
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
                      {brokerList.map((broker) => (
                        <tr key={broker.id} className="transition-colors hover:bg-background/70">
                          <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                            {broker.user.name}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textSecondary">
                            {broker.user.email}
                          </td>
                          <td className="border-b border-border px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-textPrimary">
                                {broker.brokerCode}
                              </span>
                              <Button
                                variant="ghost"
                                className="h-7 w-7 p-0"
                                aria-label={`Copy login code for ${broker.user.name}`}
                                onClick={() => void onCopyBrokerCode(broker.brokerCode)}
                                title={
                                  copiedBrokerCode === broker.brokerCode
                                    ? 'Copied'
                                    : 'Copy login code'
                                }
                              >
                                {copiedBrokerCode === broker.brokerCode ? (
                                  <Check size={14} />
                                ) : (
                                  <Copy size={14} />
                                )}
                              </Button>
                            </div>
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textSecondary">
                            {broker.dealer.name}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textPrimary">
                            {broker.performance.totalBids}
                          </td>
                          <td className="border-b border-border px-3 py-3 text-textPrimary">
                            {broker.performance.winRate}%
                          </td>
                          <td className="border-b border-border px-3 py-3">
                            {canManageBrokers ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  className="h-8 w-8 p-0"
                                  aria-label={`Edit ${broker.user.name}`}
                                  onClick={() => onEditBroker(broker)}
                                >
                                  <UserPen size={15} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="h-8 w-8 p-0 text-red-600 hover:text-red-700"
                                  aria-label={`Delete ${broker.user.name}`}
                                  onClick={() => void onDeleteBroker(broker.id)}
                                  disabled={deletingId === broker.id}
                                >
                                  <Trash2 size={15} />
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-textSecondary">Read only</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {brokerList.length === 0 ? (
                  <p className="text-sm text-textSecondary">
                    No brokers match your current search/filter criteria.
                  </p>
                ) : null}

                <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-textSecondary">
                    Showing {offset + (brokerList.length ? 1 : 0)}-{offset + brokerList.length} of{' '}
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
                </div>
              </Card>
            ) : null}
          </>
        ) : null}
      </section>
    </AppShell>
  );
}
