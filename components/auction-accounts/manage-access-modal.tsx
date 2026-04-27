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
  grants: any[]; // The initial list of grants from the page
  onGrantAdded: () => void;
  onGrantRemoved: () => void;
};

type ManageAccessModalContentProps = Omit<ManageAccessModalProps, 'open'>;

function ManageAccessModalContent({
  onClose,
  accountId,
  accountEmail,
  platform,
  grants,
  onGrantAdded,
  onGrantRemoved,
}: ManageAccessModalContentProps) {
  const { data: brokersRes } = useGet<any>('/brokers?limit=100');
  const { data: customersRes } = useGet<any>('/customers?limit=100');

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

  const { execute: submitGrant, loading: submitting, error } = usePost<any>(`/auction-accounts/${accountId}/access-grants`);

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
    } catch (err) {
      // Error handled by hook
    }
  };

  const handleRemove = async (grantId: string) => {
    if (!confirm('Are you sure you want to completely remove this access grant?')) return;
    try {
      await deleteRequest(`/auction-accounts/${accountId}/access-grants/${grantId}`);
      onGrantRemoved();
    } catch (err) {
      alert('Failed to remove grant');
    }
  };

  const mapName = (grant: any) => {
    if (grant.customer) return grant.customer.user?.name || grant.customer.companyName || 'Unknown Customer';
    if (grant.broker) return grant.broker.user?.name || grant.broker.companyName || 'Unknown Broker';
    return 'Unknown User';
  };

  const mapRole = (grant: any) => {
    if (grant.customer) return 'Customer';
    if (grant.broker) return 'Broker';
    return 'User';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div 
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded border border-border bg-card shadow-2xl relative" 
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-background/95 backdrop-blur z-10 p-6 border-b border-border flex justify-between items-start">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">Manage Access Grants</h2>
            <p className="text-sm text-textSecondary mt-1">
              {platform.toUpperCase()} &middot; <span className="text-gold font-mono">{accountEmail}</span>
            </p>
          </div>
          <Button variant="link" size="sm" onClick={onClose} className="opacity-70 hover:opacity-100">
            <X size={20} />
          </Button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-5 gap-8">
          
          {/* Active Grants List (Left Column) */}
          <div className="lg:col-span-3 space-y-4">
            <h3 className="font-semibold text-sm uppercase tracking-wider text-textSecondary mb-4">Active Assignments</h3>
            
            {grants.length === 0 ? (
              <div className="p-8 border border-border border-dashed rounded text-sm text-center text-textSecondary">
                No active grants on this account. <br/> Assign a broker or customer to allow access.
              </div>
            ) : (
              <div className="space-y-3">
                {grants.map(grant => (
                  <Card key={grant.id} className="p-4 shadow-none border-border bg-card flex flex-col gap-3 group relative overflow-hidden transition-all hover:border-gold/30 hover:shadow-md">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-lg">{mapName(grant)}</p>
                          <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-background text-textSecondary border border-border">
                            {mapRole(grant)}
                          </span>
                        </div>
                        <p className="text-xs text-textSecondary mt-1">Grant ID: {grant.id.split('-')[0]}</p>
                      </div>
                      
                      <Button variant="link" size="sm" className="h-8 px-3 text-danger hover:underline" onClick={() => handleRemove(grant.id)}>
                        Revoke Access
                      </Button>
                    </div>
                    
                    <div className="flex flex-wrap gap-2 mt-2 pt-2 border-t border-border">
                      {grant.canPlaceLiveBids && <span className="text-[11px] font-medium text-success">Live Bidding</span>}
                      {(!grant.canPlaceLiveBids && grant.canPlacePreBids) && <span className="text-[11px] font-medium text-indigo-400">Pre-Bidding</span>}
                      {grant.hideAuctionCredentials && <span className="text-[11px] font-medium text-textSecondary flex items-center gap-1 before:content-[''] before:block before:w-1 before:h-1 before:rounded-full before:bg-textSecondary">Hidden Creds</span>}
                      {grant.hideMaxBidFromCustomer && <span className="text-[11px] font-medium text-textSecondary flex items-center gap-1 before:content-[''] before:block before:w-1 before:h-1 before:rounded-full before:bg-textSecondary">Hidden Max Bids</span>}
                      {!grant.canPlaceLiveBids && !grant.canPlacePreBids && <span className="text-[11px] font-medium text-textSecondary">View Only</span>}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* Create New Grant Form (Right Column) */}
          <div className="lg:col-span-2 space-y-6 lg:border-l border-border lg:pl-8">
            <h3 className="font-semibold text-sm uppercase tracking-wider text-textSecondary">Add New Grant</h3>

            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="p-3 rounded bg-danger/10 border border-danger/30 text-danger text-sm">
                  {error}
                </div>
              )}

              <div className="space-y-3">
                <label className="text-sm font-medium">Assign To Role</label>
                <div className="flex bg-background border border-border rounded p-1">
                  <button
                    type="button"
                    className={`flex-1 text-sm py-1.5 rounded transition-colors ${assignType === 'customer' ? 'bg-card text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                    onClick={() => { setAssignType('customer'); setSelectedUserId(''); }}
                  >
                    Customer
                  </button>
                  <button
                    type="button"
                    className={`flex-1 text-sm py-1.5 rounded transition-colors ${assignType === 'broker' ? 'bg-card text-gold shadow-sm' : 'text-textSecondary hover:text-textPrimary'}`}
                    onClick={() => { setAssignType('broker'); setSelectedUserId(''); }}
                  >
                    Broker
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Select {assignType === 'customer' ? 'Customer' : 'Broker'}</label>
                <select
                  required
                  value={selectedUserId}
                  onChange={e => setSelectedUserId(e.target.value)}
                  className="w-full rounded border border-border bg-background p-2.5 text-sm text-textPrimary outline-none focus:border-gold focus:ring-1 focus:ring-gold"
                >
                  <option value="" disabled>-- Select User --</option>
                  {assignType === 'customer' && customersRes?.data?.map((u: any) => (
                    <option key={u.id} value={u.id}>{u.user?.name || u.companyName || 'Unknown Name'}</option>
                  ))}
                  {assignType === 'broker' && brokersRes?.data?.map((u: any) => (
                    <option key={u.id} value={u.id}>{u.user?.name || u.companyName || 'Unknown Name'}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-3 pt-2">
                <label className="text-sm font-medium">Permissions & Visibility</label>
                <div className="flex flex-col gap-3 text-sm flex-wrap">
                  {[
                    { key: 'canViewLiveBids', label: 'View Live Bids' },
                    { key: 'canPlacePreBids', label: 'Place Pre-Bids' },
                    { key: 'canPlaceLiveBids', label: 'Place Live Bids' },
                    { key: 'canViewInvoices', label: 'View Invoices' },
                    { key: 'canViewPayments', label: 'View Payments' },
                    { key: 'hideAuctionCredentials', label: 'Hide Root Credentials' },
                    { key: 'hideMaxBidFromCustomer', label: 'Hide Proxy Max Bids' },
                    { key: 'requireLogoutCode', label: 'Require Logout Code' },
                  ].map(opt => (
                    <label key={opt.key} className="flex items-center gap-2 cursor-pointer group">
                      <input 
                        type="checkbox" 
                        checked={permissions[opt.key as keyof typeof permissions]}
                        onChange={(e) => setPermissions(p => ({ ...p, [opt.key]: e.target.checked }))}
                        className="rounded border-border bg-background text-gold focus:ring-gold focus:ring-offset-background"
                      />
                      <span className="text-textSecondary group-hover:text-textPrimary transition-colors select-none">
                        {opt.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-4">
                <Button type="submit" className="w-full h-11" disabled={submitting || !selectedUserId}>
                  {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />}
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