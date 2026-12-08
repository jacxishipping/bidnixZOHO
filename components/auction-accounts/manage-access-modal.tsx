'use client';

import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Check, Loader2, X } from 'lucide-react';
import { useGet, usePost } from '@/hooks/useApi';
import { delete as deleteRequest } from '@/lib/api';

type ManageAccessModalProps = {
  open: boolean;
  onClose: () => void;
  accountId: string;
  accountEmail: string;
  platform: string;
  grants: Array<{
    id: string;
    brokerId: string | null;
    customerId: string | null;
    canViewLiveBids: boolean;
    canPlacePreBids: boolean;
    canPlaceLiveBids: boolean;
    canViewInvoices: boolean;
    canViewPayments: boolean;
    hideAuctionCredentials: boolean;
    hideMaxBidFromCustomer: boolean;
    requireLogoutCode: boolean;
    broker: {
      id: string;
      brokerCode: string;
      user: { id: string; name: string; email: string };
    } | null;
    customer: {
      id: string;
      customerCode: string | null;
      user: { id: string; name: string; email: string };
    } | null;
  }>;
  onGrantAdded: () => void;
  onGrantRemoved: () => void;
};

type ManageAccessModalContentProps = Omit<ManageAccessModalProps, 'open'>;

type DirectoryUser = {
  id: string;
  companyName?: string | null;
  user?: { name?: string | null } | null;
};

type DirectoryResponse = { data?: DirectoryUser[] };

type AccessGrantPayload = {
  brokerId?: string;
  customerId?: string;
  status: string;
  canViewLiveBids: boolean;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideAuctionCredentials: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
};

function ManageAccessModalContent({
  onClose,
  accountId,
  accountEmail,
  platform,
  grants,
  onGrantAdded,
  onGrantRemoved,
}: ManageAccessModalContentProps) {
  const { data: brokersRes } = useGet<DirectoryResponse>('/brokers?limit=100');
  const { data: customersRes } = useGet<DirectoryResponse>('/customers?limit=100');

  const [assignType, setAssignType] = useState<'broker' | 'customer'>('customer');
  const [selectedUserId, setSelectedUserId] = useState<string>('');

  const [permissions, setPermissions] = useState({
    canViewLiveBids: true,
    canPlacePreBids: true,
    canPlaceLiveBids: true,
    canViewInvoices: true,
    canViewPayments: true,
    hideAuctionCredentials: true,
    hideMaxBidFromCustomer: true,
    requireLogoutCode: false,
  });

  const {
    execute: submitGrant,
    loading: submitting,
    error,
  } = usePost<unknown, AccessGrantPayload>(`/auction-accounts/${accountId}/access-grants`);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;

    try {
      await submitGrant({
        brokerId: assignType === 'broker' ? selectedUserId : undefined,
        customerId: assignType === 'customer' ? selectedUserId : undefined,
        status: 'active',
        ...permissions,
      });
      onGrantAdded();
      setSelectedUserId('');
    } catch {
      // Error handled by hook
    }
  };

  const handleRemove = async (grantId: string) => {
    if (!confirm('Are you sure you want to completely remove this access grant?')) return;
    try {
      await deleteRequest(`/auction-accounts/${accountId}/access-grants/${grantId}`);
      onGrantRemoved();
    } catch {
      alert('Failed to remove grant');
    }
  };

  const mapName = (grant: ManageAccessModalProps['grants'][number]) => {
    if (grant.customer) return grant.customer.user.name;
    if (grant.broker) return grant.broker.user.name;
    return 'Unknown User';
  };

  const mapRole = (grant: ManageAccessModalProps['grants'][number]) => {
    if (grant.customer) return 'Customer';
    if (grant.broker) return 'Broker';
    return 'User';
  };

  return (
    <div
      className="bg-background/80 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="border-border bg-card relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-border bg-background/95 sticky top-0 z-10 flex items-start justify-between border-b p-6 backdrop-blur">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Manage Access Grants</h2>
            <p className="text-textSecondary mt-1 text-sm">
              {platform.toUpperCase()} &middot;{' '}
              <span className="text-gold font-mono">{accountEmail}</span>
            </p>
          </div>
          <Button
            variant="link"
            size="sm"
            onClick={onClose}
            className="opacity-70 hover:opacity-100"
          >
            <X size={20} />
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-8 p-6 lg:grid-cols-5">
          {/* Active Grants List (Left Column) */}
          <div className="space-y-4 lg:col-span-3">
            <h3 className="text-textSecondary mb-4 text-sm font-semibold tracking-wider uppercase">
              Active Assignments
            </h3>

            {grants.length === 0 ? (
              <div className="border-border text-textSecondary rounded border border-dashed p-8 text-center text-sm">
                No active grants on this account. <br /> Assign a broker or customer to allow
                access.
              </div>
            ) : (
              <div className="space-y-3">
                {grants.map((grant) => (
                  <Card
                    key={grant.id}
                    className="group border-border bg-card hover:border-gold/30 relative flex flex-col gap-3 overflow-hidden p-4 shadow-none transition-all hover:shadow-md"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-lg font-semibold">{mapName(grant)}</p>
                          <span className="border-border bg-background text-textSecondary rounded border px-2 py-0.5 text-[10px] font-bold uppercase">
                            {mapRole(grant)}
                          </span>
                        </div>
                        <p className="text-textSecondary mt-1 text-xs">
                          {grant.broker?.user.email ??
                            grant.customer?.user.email ??
                            'Email unavailable'}
                        </p>
                      </div>

                      <Button
                        variant="link"
                        size="sm"
                        className="text-danger h-8 px-3 hover:underline"
                        onClick={() => handleRemove(grant.id)}
                      >
                        Revoke Access
                      </Button>
                    </div>

                    <div className="border-border mt-2 flex flex-wrap gap-2 border-t pt-2">
                      {grant.canPlaceLiveBids && (
                        <span className="text-success text-[11px] font-medium">Live Bidding</span>
                      )}
                      {!grant.canPlaceLiveBids && grant.canPlacePreBids && (
                        <span className="text-[11px] font-medium text-indigo-400">Pre-Bidding</span>
                      )}
                      {grant.canViewInvoices && (
                        <span className="text-textSecondary text-[11px] font-medium">Invoices</span>
                      )}
                      {grant.canViewPayments && (
                        <span className="text-textSecondary text-[11px] font-medium">Payments</span>
                      )}
                      {grant.hideAuctionCredentials && (
                        <span className="text-textSecondary before:bg-textSecondary flex items-center gap-1 text-[11px] font-medium before:block before:h-1 before:w-1 before:rounded-full before:content-['']">
                          Hidden Creds
                        </span>
                      )}
                      {grant.hideMaxBidFromCustomer && (
                        <span className="text-textSecondary before:bg-textSecondary flex items-center gap-1 text-[11px] font-medium before:block before:h-1 before:w-1 before:rounded-full before:content-['']">
                          Hidden Max Bids
                        </span>
                      )}
                      {!grant.canPlaceLiveBids && !grant.canPlacePreBids && (
                        <span className="text-textSecondary text-[11px] font-medium">
                          View Only
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Create New Grant Form (Right Column) */}
          <div className="border-border space-y-6 lg:col-span-2 lg:border-l lg:pl-8">
            <h3 className="text-textSecondary text-sm font-semibold tracking-wider uppercase">
              Add New Grant
            </h3>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="bg-danger/10 border-danger/30 text-danger rounded border p-3 text-sm">
                  {error}
                </div>
              )}

              <div className="space-y-3">
                <label className="text-sm font-medium">Assign To Role</label>
                <div className="border-border bg-background flex rounded border p-1">
                  <button
                    type="button"
                    className={`flex-1 rounded py-1.5 text-sm transition-colors ${assignType === 'customer' ? 'bg-card text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                    onClick={() => {
                      setAssignType('customer');
                      setSelectedUserId('');
                    }}
                  >
                    Customer
                  </button>
                  <button
                    type="button"
                    className={`flex-1 rounded py-1.5 text-sm transition-colors ${assignType === 'broker' ? 'bg-card text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                    onClick={() => {
                      setAssignType('broker');
                      setSelectedUserId('');
                    }}
                  >
                    Broker
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Select {assignType === 'customer' ? 'Customer' : 'Broker'}
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="border-border bg-background text-textPrimary focus:border-gold focus:ring-gold w-full rounded border p-2.5 text-sm outline-none focus:ring-1"
                >
                  <option value="" disabled>
                    -- Select User --
                  </option>
                  {assignType === 'customer' &&
                    customersRes?.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.user?.name || u.companyName || 'Unknown Name'}
                      </option>
                    ))}
                  {assignType === 'broker' &&
                    brokersRes?.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.user?.name || u.companyName || 'Unknown Name'}
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-3 pt-2">
                <label className="text-sm font-medium">Permissions & Visibility</label>
                <div className="flex flex-col flex-wrap gap-3 text-sm">
                  {[
                    { key: 'canViewLiveBids', label: 'View Live Bids' },
                    { key: 'canPlacePreBids', label: 'Place Pre-Bids' },
                    { key: 'canPlaceLiveBids', label: 'Place Live Bids' },
                    { key: 'canViewInvoices', label: 'View Invoices' },
                    { key: 'canViewPayments', label: 'View Payments' },
                    { key: 'hideAuctionCredentials', label: 'Hide Root Credentials' },
                    { key: 'hideMaxBidFromCustomer', label: 'Hide Proxy Max Bids' },
                    { key: 'requireLogoutCode', label: 'Require Logout Code' },
                  ].map((opt) => (
                    <label key={opt.key} className="group flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={permissions[opt.key as keyof typeof permissions]}
                        onChange={(e) =>
                          setPermissions((p) => ({ ...p, [opt.key]: e.target.checked }))
                        }
                        className="border-border bg-background text-gold focus:ring-gold focus:ring-offset-background rounded"
                      />
                      <span className="text-textSecondary group-hover:text-textPrimary transition-colors select-none">
                        {opt.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <Button
                  type="submit"
                  className="h-11 w-full"
                  disabled={submitting || !selectedUserId}
                >
                  {submitting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="mr-2 h-4 w-4" />
                  )}
                  {submitting ? 'Granting Access...' : 'Grant Access'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ManageAccessModal({
  open,
  onClose,
  accountId,
  accountEmail,
  platform,
  grants,
  onGrantAdded,
  onGrantRemoved,
}: ManageAccessModalProps) {
  if (!open) return null;

  return (
    <ManageAccessModalContent
      key={accountId}
      onClose={onClose}
      accountId={accountId}
      accountEmail={accountEmail}
      platform={platform}
      grants={grants}
      onGrantAdded={onGrantAdded}
      onGrantRemoved={onGrantRemoved}
    />
  );
}
