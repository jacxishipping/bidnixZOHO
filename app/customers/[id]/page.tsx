'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import type { PaginatedResponse } from '@/shared/types';

type CustomerProfile = {
  id: string;
  customerCode: string | null;
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
  dealer: {
    id: string;
    name: string;
  };
  vehicles: Array<{
    id: string;
    lotNumber: string;
    platform: 'copart' | 'iaai';
    status: 'watching' | 'bidding' | 'won' | 'lost';
    createdAt: string;
  }>;
  purchases: Array<{
    id: string;
    vehicleId: string;
    finalPrice: number | string;
    fees: number | string;
    totalCost: number | string;
    createdAt: string;
  }>;
  history: {
    totalVehicles: number;
    totalPurchases: number;
    totalSpent: number;
  };
};

type CustomerPolicy = {
  id: string;
  maxBidAmount: number | string | null;
  maxActiveVehicles: number | null;
  maxDailyBids: number | null;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  notes: string | null;
  updatedAt: string;
};

type ActivityEvent = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  createdAt: string;
};

type PolicyFormState = {
  maxBidAmount: string;
  maxActiveVehicles: string;
  maxDailyBids: string;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  notes: string;
};

const defaultPolicyForm: PolicyFormState = {
  maxBidAmount: '',
  maxActiveVehicles: '',
  maxDailyBids: '',
  allowLiveBidding: true,
  allowPreBidding: true,
  canSeeAuctionName: true,
  canSeeSellerName: true,
  canSeeExactFees: false,
  canSeeMaxBid: false,
  canSeeUnscheduledVehicles: false,
  notes: '',
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const statusToneMap = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
} as const;

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [copiedCustomerCode, setCopiedCustomerCode] = useState<string | null>(null);
  const [policyVersion, setPolicyVersion] = useState(0);
  const { data, loading, error } = useGet<CustomerProfile>(`/customers/${id}`);
  const { data: policyResponse } = useGet<PaginatedResponse<CustomerPolicy>>(`/customer-policies?customerId=${id}&limit=1&offset=0&_v=${policyVersion}`);
  const { data: activityResponse } = useGet<PaginatedResponse<ActivityEvent>>(`/activity?customerId=${id}&limit=8&offset=0`);
  const [policyForm, setPolicyForm] = useState<PolicyFormState>(defaultPolicyForm);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const formatDate = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    [],
  );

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

  useEffect(() => {
    const policy = policyResponse?.data?.[0];

    if (!policy) {
      setPolicyForm(defaultPolicyForm);
      return;
    }

    setPolicyForm({
      maxBidAmount: policy.maxBidAmount === null ? '' : String(policy.maxBidAmount),
      maxActiveVehicles: policy.maxActiveVehicles === null ? '' : String(policy.maxActiveVehicles),
      maxDailyBids: policy.maxDailyBids === null ? '' : String(policy.maxDailyBids),
      allowLiveBidding: policy.allowLiveBidding,
      allowPreBidding: policy.allowPreBidding,
      canSeeAuctionName: policy.canSeeAuctionName,
      canSeeSellerName: policy.canSeeSellerName,
      canSeeExactFees: policy.canSeeExactFees,
      canSeeMaxBid: policy.canSeeMaxBid,
      canSeeUnscheduledVehicles: policy.canSeeUnscheduledVehicles,
      notes: policy.notes ?? '',
    });
  }, [policyResponse]);

  const policy = policyResponse?.data?.[0] ?? null;
  const activity = activityResponse?.data ?? [];

  const onSavePolicy = async () => {
    setSavingPolicy(true);

    try {
      await post('/customer-policies', {
        customerId: id,
        maxBidAmount: policyForm.maxBidAmount ? Number(policyForm.maxBidAmount) : undefined,
        maxActiveVehicles: policyForm.maxActiveVehicles ? Number(policyForm.maxActiveVehicles) : undefined,
        maxDailyBids: policyForm.maxDailyBids ? Number(policyForm.maxDailyBids) : undefined,
        allowLiveBidding: policyForm.allowLiveBidding,
        allowPreBidding: policyForm.allowPreBidding,
        canSeeAuctionName: policyForm.canSeeAuctionName,
        canSeeSellerName: policyForm.canSeeSellerName,
        canSeeExactFees: policyForm.canSeeExactFees,
        canSeeMaxBid: policyForm.canSeeMaxBid,
        canSeeUnscheduledVehicles: policyForm.canSeeUnscheduledVehicles,
        notes: policyForm.notes.trim() || undefined,
      });

      setPolicyVersion((current) => current + 1);
      showToast({ title: 'Policy saved', description: 'Customer controls were updated successfully.', variant: 'success' });
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save customer policy.';
      showToast({ title: 'Policy save failed', description: message, variant: 'error' });
    } finally {
      setSavingPolicy(false);
    }
  };

  const renderToggle = (label: string, key: keyof PolicyFormState) => (
    <button
      type="button"
      className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${policyForm[key] ? 'border-gold bg-gold/10 text-textPrimary' : 'border-border bg-background text-textSecondary'}`}
      onClick={() => setPolicyForm((current) => ({ ...current, [key]: !current[key] as never }))}
    >
      <span className="block font-medium">{label}</span>
      <span className="mt-1 block text-xs uppercase tracking-wide">{policyForm[key] ? 'Enabled' : 'Restricted'}</span>
    </button>
  );

  if (!loading && !data && !error) {
    notFound();
  }

  if (loading && !data) {
    return (
      <AppShell>
        <PageSkeleton cards={3} rows={7} />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <ApiFallback title="Unable to load customer" message={error} />
      </AppShell>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <AppShell>
      <section className="space-y-6">
        <div className="space-y-2">
          <Link href="/customers" className="inline-flex items-center gap-2 text-sm text-textSecondary hover:text-textPrimary">
            <ArrowLeft size={14} />
            Back to customers
          </Link>
          <h1 className="text-2xl font-semibold">{data.user.name}</h1>
          <p className="text-sm text-textSecondary">{data.user.email}</p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Total vehicles</p>
            <p className="text-2xl font-semibold">{data.history.totalVehicles}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Total purchases</p>
            <p className="text-2xl font-semibold">{data.history.totalPurchases}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-textSecondary">Total spent</p>
            <p className="text-2xl font-semibold">{usd.format(data.history.totalSpent)}</p>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-textSecondary">Customer ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{data.id}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Access code</p>
              {data.customerCode ? (
                <div className="mt-1 flex items-center gap-2">
                  <p className="text-sm font-medium text-textPrimary">{data.customerCode}</p>
                  <Button
                    variant="ghost"
                    className="h-7 w-7 p-0"
                    aria-label={`Copy access code for ${data.user.name}`}
                    onClick={() => void onCopyCustomerCode(data.customerCode as string)}
                    title={copiedCustomerCode === data.customerCode ? 'Copied' : 'Copy access code'}
                  >
                    {copiedCustomerCode === data.customerCode ? <Check size={14} /> : <Copy size={14} />}
                  </Button>
                </div>
              ) : (
                <p className="mt-1 text-sm font-medium text-textPrimary">Unavailable</p>
              )}
            </div>
            <div>
              <p className="text-sm text-textSecondary">Dealer</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">{data.dealer.name}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">User role</p>
              <p className="mt-1 text-sm font-medium capitalize text-textPrimary">{data.user.role}</p>
            </div>
          </div>
        </Card>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-1 p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Vehicles List</h2>
            <ul className="space-y-3">
              {data.vehicles.length === 0 ? (
                <li className="rounded-lg border border-border bg-background p-3 text-sm text-textSecondary">
                  No vehicles are linked to this customer yet.
                </li>
              ) : (
                data.vehicles.map((vehicle) => (
                  <li key={vehicle.id} className="rounded-lg border border-border bg-background p-3">
                    <p className="text-sm font-medium text-textPrimary">Lot {vehicle.lotNumber}</p>
                    <p className="text-xs uppercase tracking-wide text-textSecondary">{vehicle.platform}</p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <StatusBadge label={vehicle.status} tone={statusToneMap[vehicle.status]} />
                      <span className="text-xs text-textSecondary">{formatDate.format(new Date(vehicle.createdAt))}</span>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </Card>

          <Card className="xl:col-span-2 p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Purchases</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Date', 'Vehicle ID', 'Final price', 'Fees', 'Total'].map((column) => (
                      <th key={column} className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.purchases.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-center text-textSecondary" colSpan={5}>
                        No purchases are linked to this customer yet.
                      </td>
                    </tr>
                  ) : (
                    data.purchases.map((purchase) => (
                      <tr key={purchase.id} className="hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 text-textSecondary">{formatDate.format(new Date(purchase.createdAt))}</td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">{purchase.vehicleId}</td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">{usd.format(Number(purchase.finalPrice))}</td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">{usd.format(Number(purchase.fees))}</td>
                        <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">{usd.format(Number(purchase.totalCost))}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Customer Policy</h2>
                <p className="text-sm text-textSecondary">Update bid controls and visibility rules for this account.</p>
              </div>
              {policy ? <p className="text-xs text-textSecondary">Updated {formatDate.format(new Date(policy.updatedAt))}</p> : null}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <Input placeholder="Max bid amount" type="number" min="0" value={policyForm.maxBidAmount} onChange={(event) => setPolicyForm((current) => ({ ...current, maxBidAmount: event.target.value }))} />
              <Input placeholder="Max active vehicles" type="number" min="0" value={policyForm.maxActiveVehicles} onChange={(event) => setPolicyForm((current) => ({ ...current, maxActiveVehicles: event.target.value }))} />
              <Input placeholder="Max daily bids" type="number" min="0" value={policyForm.maxDailyBids} onChange={(event) => setPolicyForm((current) => ({ ...current, maxDailyBids: event.target.value }))} />
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {renderToggle('Allow live bidding', 'allowLiveBidding')}
              {renderToggle('Allow pre-bidding', 'allowPreBidding')}
              {renderToggle('Show auction names', 'canSeeAuctionName')}
              {renderToggle('Show seller names', 'canSeeSellerName')}
              {renderToggle('Show exact fees', 'canSeeExactFees')}
              {renderToggle('Show max bid', 'canSeeMaxBid')}
              {renderToggle('Show unscheduled vehicles', 'canSeeUnscheduledVehicles')}
            </div>

            <Input placeholder="Policy notes" value={policyForm.notes} onChange={(event) => setPolicyForm((current) => ({ ...current, notes: event.target.value }))} />

            <div className="flex justify-end">
              <Button onClick={() => void onSavePolicy()} disabled={savingPolicy}>{savingPolicy ? 'Saving policy...' : 'Save policy'}</Button>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Recent Activity</h2>
                <p className="text-sm text-textSecondary">Latest activity events recorded for this customer.</p>
              </div>
            </div>
            <ul className="space-y-3">
              {activity.length === 0 ? (
                <li className="rounded-lg border border-border bg-background p-3 text-sm text-textSecondary">No activity has been recorded yet.</li>
              ) : activity.map((event) => (
                <li key={event.id} className="rounded-lg border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-textPrimary">{event.title}</p>
                    <span className="text-xs uppercase tracking-wide text-textSecondary">{event.type.replace(/_/g, ' ')}</span>
                  </div>
                  {event.body ? <p className="mt-2 text-sm text-textSecondary">{event.body}</p> : null}
                  <p className="mt-2 text-xs text-textSecondary">{new Date(event.createdAt).toLocaleString('en-US')}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}
