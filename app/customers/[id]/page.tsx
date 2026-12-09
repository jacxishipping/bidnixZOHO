'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { Check, Copy, Key, RefreshCw, ShieldCheck, ShieldOff, ShieldX } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import type { PaginatedResponse } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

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
  requireBrokerApproval: boolean;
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

type AccessGrantStatus = 'active' | 'suspended' | 'revoked';

type CustomerGrant = {
  id: string;
  status: AccessGrantStatus;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideMaxBidFromCustomer: boolean;
  hideAuctionCredentials: boolean;
  requireLogoutCode: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  auctionAccount: { id: string; platform: string; email: string } | null;
};

type PolicyFormState = {
  maxBidAmount: string;
  maxActiveVehicles: string;
  maxDailyBids: string;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  requireBrokerApproval: boolean;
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
  requireBrokerApproval: true,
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

const grantActionPastTense = {
  revoke: 'revoked',
  suspend: 'suspended',
  reinstate: 'reinstated',
} as const;

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const [copiedCustomerCode, setCopiedCustomerCode] = useState<string | null>(null);
  const [policyVersion, setPolicyVersion] = useState(0);
  const [grantVersion, setGrantVersion] = useState(0);
  const [grantActionLoading, setGrantActionLoading] = useState<string | null>(null);
  const { data, loading, error, errorInfo } = useGet<CustomerProfile>(`/customers/${id}`);
  const { data: policyResponse } = useGet<PaginatedResponse<CustomerPolicy>>(
    `/customer-policies?customerId=${id}&limit=1&offset=0&_v=${policyVersion}`,
  );
  const { data: activityResponse } = useGet<PaginatedResponse<ActivityEvent>>(
    `/activity?customerId=${id}&limit=8&offset=0`,
  );
  const { data: grantsResponse } = useGet<PaginatedResponse<CustomerGrant>>(
    `/auction-account-access-grants?customerId=${id}&limit=20&offset=0&_v=${grantVersion}`,
  );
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
      requireBrokerApproval: policy.requireBrokerApproval,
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
  const grants = grantsResponse?.data ?? [];

  const handleGrantAction = async (grantId: string, action: 'revoke' | 'suspend' | 'reinstate') => {
    if (action === 'revoke' && !confirm('Revoke this access grant? This cannot be undone.')) return;
    setGrantActionLoading(grantId);
    try {
      await post(`/auction-account-access-grants/${grantId}/${action}`, {});
      showToast({ title: `Grant ${grantActionPastTense[action]}`, variant: 'success' });
      setGrantVersion((v) => v + 1);
    } catch (err: any) {
      showToast({
        title: `Failed to ${action}`,
        description: err?.message ?? String(err),
        variant: 'error',
      });
    } finally {
      setGrantActionLoading(null);
    }
  };

  const onSavePolicy = async () => {
    setSavingPolicy(true);

    try {
      await post('/customer-policies', {
        customerId: id,
        maxBidAmount: policyForm.maxBidAmount ? Number(policyForm.maxBidAmount) : undefined,
        maxActiveVehicles: policyForm.maxActiveVehicles
          ? Number(policyForm.maxActiveVehicles)
          : undefined,
        maxDailyBids: policyForm.maxDailyBids ? Number(policyForm.maxDailyBids) : undefined,
        allowLiveBidding: policyForm.allowLiveBidding,
        allowPreBidding: policyForm.allowPreBidding,
        requireBrokerApproval: policyForm.requireBrokerApproval,
        canSeeAuctionName: policyForm.canSeeAuctionName,
        canSeeSellerName: policyForm.canSeeSellerName,
        canSeeExactFees: policyForm.canSeeExactFees,
        canSeeMaxBid: policyForm.canSeeMaxBid,
        canSeeUnscheduledVehicles: policyForm.canSeeUnscheduledVehicles,
        notes: policyForm.notes.trim() || undefined,
      });

      setPolicyVersion((current) => current + 1);
      showToast({
        title: 'Policy saved',
        description: 'Customer controls were updated successfully.',
        variant: 'success',
      });
    } catch (saveError) {
      const message =
        saveError instanceof Error ? saveError.message : 'Unable to save customer policy.';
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
      <span className="mt-1 block text-xs uppercase tracking-wide">
        {policyForm[key] ? 'Enabled' : 'Restricted'}
      </span>
    </button>
  );

  if (!loading && errorInfo?.status === 404) {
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

  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Customers', href: '/customers' },
    { label: data.user.name },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={data.user.name}
          description={`${data.user.email} · Dealer: ${data.dealer.name}`}
          breadcrumbs={breadcrumbs}
          badge={{ label: 'Customer', tone: 'info' }}
        />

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
                    {copiedCustomerCode === data.customerCode ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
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
              <p className="mt-1 text-sm font-medium capitalize text-textPrimary">
                {data.user.role}
              </p>
            </div>
          </div>
        </Card>

        {/* Access Grants */}
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Auction Account Access</h2>
              <p className="text-sm text-textSecondary">
                Auction accounts this customer can access and their permission flags.
              </p>
            </div>
            <Link href="/auction-accounts/assignments">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-textSecondary hover:text-textPrimary"
              >
                View all assignments
              </Button>
            </Link>
          </div>
          {grants.length === 0 ? (
            <p className="rounded-lg border border-border bg-background p-4 text-sm text-textSecondary">
              No auction account grants are assigned to this customer.
            </p>
          ) : (
            <div className="space-y-3">
              {grants.map((grant) => (
                <div key={grant.id} className="rounded-lg border border-border bg-background p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Key size={14} className="shrink-0 text-textSecondary" />
                        {grant.auctionAccount
                          ? `${grant.auctionAccount.platform.toUpperCase()} — ${grant.auctionAccount.email}`
                          : 'Unknown account'}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {grant.canPlacePreBids && (
                          <Badge tone="muted" className="text-xs">
                            Pre-bids
                          </Badge>
                        )}
                        {grant.canPlaceLiveBids && (
                          <Badge tone="muted" className="text-xs">
                            Live bids
                          </Badge>
                        )}
                        {grant.canViewInvoices && (
                          <Badge tone="muted" className="text-xs">
                            Invoices
                          </Badge>
                        )}
                        {grant.hideMaxBidFromCustomer && (
                          <Badge tone="warning" className="text-xs">
                            Max-bid hidden
                          </Badge>
                        )}
                        {grant.requireLogoutCode && (
                          <Badge tone="warning" className="text-xs">
                            Logout code
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {grant.status === 'active' ? (
                        <ShieldCheck size={16} className="text-emerald-400" />
                      ) : grant.status === 'suspended' ? (
                        <ShieldOff size={16} className="text-amber-400" />
                      ) : (
                        <ShieldX size={16} className="text-rose-400" />
                      )}
                      <span
                        className={`text-xs font-medium capitalize ${grant.status === 'active' ? 'text-emerald-400' : grant.status === 'suspended' ? 'text-amber-400' : 'text-rose-400'}`}
                      >
                        {grant.status}
                      </span>
                      {grant.status === 'active' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 text-xs"
                            disabled={grantActionLoading === grant.id}
                            onClick={() => handleGrantAction(grant.id, 'suspend')}
                          >
                            Suspend
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
                            disabled={grantActionLoading === grant.id}
                            onClick={() => handleGrantAction(grant.id, 'revoke')}
                          >
                            Revoke
                          </Button>
                        </>
                      )}
                      {grant.status === 'suspended' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-emerald-500/50 text-xs text-emerald-400 hover:bg-emerald-500/10"
                            disabled={grantActionLoading === grant.id}
                            onClick={() => handleGrantAction(grant.id, 'reinstate')}
                          >
                            <RefreshCw size={10} className="mr-1" />
                            Reinstate
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-6 border-rose-500/50 text-xs text-rose-400 hover:bg-rose-500/10"
                            disabled={grantActionLoading === grant.id}
                            onClick={() => handleGrantAction(grant.id, 'revoke')}
                          >
                            Revoke
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                  {(grant.startsAt || grant.endsAt) && (
                    <p className="mt-2 text-xs text-textSecondary">
                      {grant.startsAt && `From ${new Date(grant.startsAt).toLocaleDateString()} `}
                      {grant.endsAt && `· Expires ${new Date(grant.endsAt).toLocaleDateString()}`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="p-4 sm:p-5 xl:col-span-1">
            <ul className="space-y-3">
              {data.vehicles.length === 0 ? (
                <li className="rounded-lg border border-border bg-background p-3 text-sm text-textSecondary">
                  No vehicles are linked to this customer yet.
                </li>
              ) : (
                data.vehicles.map((vehicle) => (
                  <li
                    key={vehicle.id}
                    className="rounded-lg border border-border bg-background p-3"
                  >
                    <p className="text-sm font-medium text-textPrimary">Lot {vehicle.lotNumber}</p>
                    <p className="text-xs uppercase tracking-wide text-textSecondary">
                      {vehicle.platform}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <StatusBadge label={vehicle.status} tone={statusToneMap[vehicle.status]} />
                      <span className="text-xs text-textSecondary">
                        {formatDate.format(new Date(vehicle.createdAt))}
                      </span>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </Card>

          <Card className="p-4 sm:p-5 xl:col-span-2">
            <h2 className="mb-4 text-base font-semibold">Purchases</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Date', 'Vehicle ID', 'Final price', 'Fees', 'Total'].map((column) => (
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
                  {data.purchases.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-center text-textSecondary" colSpan={5}>
                        No purchases are linked to this customer yet.
                      </td>
                    </tr>
                  ) : (
                    data.purchases.map((purchase) => (
                      <tr key={purchase.id} className="hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {formatDate.format(new Date(purchase.createdAt))}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">
                          {purchase.vehicleId}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">
                          {usd.format(Number(purchase.finalPrice))}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textPrimary">
                          {usd.format(Number(purchase.fees))}
                        </td>
                        <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                          {usd.format(Number(purchase.totalCost))}
                        </td>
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
                <p className="text-sm text-textSecondary">
                  Update bid controls and visibility rules for this account.
                </p>
              </div>
              {policy ? (
                <p className="text-xs text-textSecondary">
                  Updated {formatDate.format(new Date(policy.updatedAt))}
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <Input
                placeholder="Max bid amount"
                type="number"
                min="0"
                value={policyForm.maxBidAmount}
                onChange={(event) =>
                  setPolicyForm((current) => ({ ...current, maxBidAmount: event.target.value }))
                }
              />
              <Input
                placeholder="Max active vehicles"
                type="number"
                min="0"
                value={policyForm.maxActiveVehicles}
                onChange={(event) =>
                  setPolicyForm((current) => ({
                    ...current,
                    maxActiveVehicles: event.target.value,
                  }))
                }
              />
              <Input
                placeholder="Max daily bids"
                type="number"
                min="0"
                value={policyForm.maxDailyBids}
                onChange={(event) =>
                  setPolicyForm((current) => ({ ...current, maxDailyBids: event.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {renderToggle('Allow live bidding', 'allowLiveBidding')}
              {renderToggle('Allow pre-bidding', 'allowPreBidding')}
              {renderToggle('Require broker approval', 'requireBrokerApproval')}
              {renderToggle('Show auction names', 'canSeeAuctionName')}
              {renderToggle('Show seller names', 'canSeeSellerName')}
              {renderToggle('Show exact fees', 'canSeeExactFees')}
              {renderToggle('Show max bid', 'canSeeMaxBid')}
              {renderToggle('Show unscheduled vehicles', 'canSeeUnscheduledVehicles')}
            </div>

            <Input
              placeholder="Policy notes"
              value={policyForm.notes}
              onChange={(event) =>
                setPolicyForm((current) => ({ ...current, notes: event.target.value }))
              }
            />

            <div className="flex justify-end">
              <Button onClick={() => void onSavePolicy()} disabled={savingPolicy}>
                {savingPolicy ? 'Saving policy...' : 'Save policy'}
              </Button>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Recent Activity</h2>
                <p className="text-sm text-textSecondary">
                  Latest activity events recorded for this customer.
                </p>
              </div>
            </div>
            <ul className="space-y-3">
              {activity.length === 0 ? (
                <li className="rounded-lg border border-border bg-background p-3 text-sm text-textSecondary">
                  No activity has been recorded yet.
                </li>
              ) : (
                activity.map((event) => (
                  <li key={event.id} className="rounded-lg border border-border bg-background p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium text-textPrimary">{event.title}</p>
                      <span className="text-xs uppercase tracking-wide text-textSecondary">
                        {event.type.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {event.body ? (
                      <p className="mt-2 text-sm text-textSecondary">{event.body}</p>
                    ) : null}
                    <p className="mt-2 text-xs text-textSecondary">
                      {new Date(event.createdAt).toLocaleString('en-US')}
                    </p>
                  </li>
                ))
              )}
            </ul>
          </Card>
        </div>
      </section>
    </AppShell>
  );
}
