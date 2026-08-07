'use client';

import Link from 'next/link';
import { FormEvent, use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import { Building2, Users, Gavel, CreditCard, TrendingUp, Loader2, Pencil } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/ui/toast-provider';
import type { Dealer, BrokerListItem, Bid, PaginatedResponse, BidStatus } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

const statusToneMap: Record<BidStatus, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  pending: 'muted',
  submitted: 'highlight',
  outbid: 'danger',
  won: 'success',
  lost: 'danger',
  cancelled: 'warning',
};

type DealerTeamMember = {
  id: string;
  name: string;
  email: string;
  role: 'dealer' | 'broker' | 'customer';
  profileId: string | null;
  profileCode: string | null;
  createdAt: string;
};

export default function DealerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);
  const canManageTeam = currentUser?.role === 'admin' || currentUser?.role === 'dealer';
  const { data: dealer, loading, error } = useGet<Dealer>(`/dealers/${id}`);
  const { data: teamResponse, error: teamError } = useGet<DealerTeamMember[]>(
    canManageTeam ? `/dealers/${id}/users` : null,
  );
  const { data: brokersData } = useGet<PaginatedResponse<BrokerListItem>>(
    `/brokers?dealerId=${id}&limit=50&offset=0`,
  );
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>(
    `/bids?dealerId=${id}&limit=20&offset=0`,
  );
  const [teamMembers, setTeamMembers] = useState<DealerTeamMember[]>([]);
  const [editingMember, setEditingMember] = useState<DealerTeamMember | null>(null);
  const [memberForm, setMemberForm] = useState({ name: '', email: '', password: '' });
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);

  useEffect(() => {
    setTeamMembers(teamResponse ?? []);
  }, [teamResponse]);

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  if (!loading && !dealer && !error) notFound();
  if (loading && !dealer)
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  if (error)
    return (
      <AppShell>
        <ApiFallback title="Unable to load dealer" message={error} />
      </AppShell>
    );
  if (!dealer) return null;

  const brokers = brokersData?.data ?? [];
  const bids = bidsData?.data ?? [];
  const wonBids = bids.filter((b) => b.status === 'won');
  const totalBidAmount = bids.reduce((sum, b) => sum + Number(b.amount), 0);

  const openMemberEditor = (member: DealerTeamMember) => {
    setEditingMember(member);
    setMemberForm({ name: member.name, email: member.email, password: '' });
  };

  const updateTeamMember = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingMember) return;

    setSavingMemberId(editingMember.id);
    try {
      const updatedMember = await patch<
        DealerTeamMember,
        { name: string; email: string; password?: string }
      >(`/dealers/${id}/users/${editingMember.id}`, {
        name: memberForm.name,
        email: memberForm.email,
        ...(memberForm.password ? { password: memberForm.password } : {}),
      });
      setTeamMembers((current) =>
        current.map((member) => (member.id === updatedMember.id ? updatedMember : member)),
      );
      setEditingMember(null);
      showToast({
        title: 'Team member updated',
        description:
          memberForm.email.trim().toLowerCase() !== editingMember.email.toLowerCase()
            ? 'Profile updated. A verification email was sent to the new address.'
            : memberForm.password
              ? 'Profile updated and active sessions revoked.'
              : 'Profile updated.',
        variant: 'success',
      });
    } catch (updateError) {
      showToast({
        title: 'Update failed',
        description:
          updateError instanceof Error ? updateError.message : 'Unable to update team member.',
        variant: 'error',
      });
    } finally {
      setSavingMemberId(null);
    }
  };

  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Dealers', href: '/dealers' },
    { label: dealer.name },
  ];

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title={dealer.name}
          description={`Owner: ${dealer.owner.name} (${dealer.owner.email})`}
          breadcrumbs={breadcrumbs}
          badge={{ label: 'Dealer', tone: 'info' }}
          actions={<Building2 size={24} className="text-gold" />}
        />

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Users size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Brokers</p>
                <p className="text-2xl font-semibold">{brokers.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <Gavel size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Recent Bids</p>
                <p className="text-2xl font-semibold">{bids.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <TrendingUp size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Won Bids</p>
                <p className="text-2xl font-semibold">{wonBids.length}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <CreditCard size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Total Bid Value</p>
                <p className="text-2xl font-semibold">{usd.format(totalBidAmount)}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Dealer Info */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Dealer Information</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-sm text-textSecondary">Dealer ID</p>
              <p className="mt-1 break-all text-sm font-medium text-textPrimary">{dealer.id}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Owner</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">{dealer.owner.name}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Owner Email</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">{dealer.owner.email}</p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Created</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">
                {formatDate.format(new Date(dealer.createdAt))}
              </p>
            </div>
            <div>
              <p className="text-sm text-textSecondary">Updated</p>
              <p className="mt-1 text-sm font-medium text-textPrimary">
                {formatDate.format(new Date(dealer.updatedAt))}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Linked Auction Accounts</h2>
              <p className="text-sm text-textSecondary">
                Read-only visibility for auction accounts connected by this dealer.
              </p>
            </div>
            <span className="text-sm text-textSecondary">
              {dealer.auctionAccounts.length} total
            </span>
          </div>
          {dealer.auctionAccounts.length === 0 ? (
            <p className="text-sm text-textSecondary">
              No auction accounts are linked to this dealer.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Platform', 'Account Email', 'Status', 'Linked On'].map((heading) => (
                      <th
                        key={heading}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {dealer.auctionAccounts.map((account) => (
                    <tr key={account.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {account.platform.toUpperCase()}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {account.email}
                      </td>
                      <td className="border-b border-border px-3 py-3 capitalize text-textSecondary">
                        {account.status}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {formatDate.format(new Date(account.createdAt))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {canManageTeam ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Team Members</h2>
                <p className="text-sm text-textSecondary">
                  Manage the dealership owner, brokers, and customers.
                </p>
              </div>
              <span className="text-sm text-textSecondary">{teamMembers.length} total</span>
            </div>
            {teamError ? (
              <ApiFallback title="Unable to load team members" message={teamError} />
            ) : teamMembers.length === 0 ? (
              <p className="text-sm text-textSecondary">
                No team members are assigned to this dealer.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-separate border-spacing-0 text-left text-sm">
                  <thead>
                    <tr>
                      {['Name', 'Email', 'Role', 'Profile code', 'Joined', 'Actions'].map(
                        (heading) => (
                          <th
                            key={heading}
                            className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                          >
                            {heading}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {teamMembers.map((member) => (
                      <tr key={member.id} className="transition-colors hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                          {member.name}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {member.email}
                        </td>
                        <td className="border-b border-border px-3 py-3 capitalize text-textSecondary">
                          {member.role}
                        </td>
                        <td className="border-b border-border px-3 py-3 font-mono text-textSecondary">
                          {member.profileCode ?? 'Owner'}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {formatDate.format(new Date(member.createdAt))}
                        </td>
                        <td className="border-b border-border px-3 py-3">
                          <Button
                            variant="ghost"
                            className="h-8 gap-2 px-2"
                            onClick={() => openMemberEditor(member)}
                          >
                            <Pencil size={14} />
                            Edit
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ) : null}

        {/* Brokers List */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Brokers ({brokers.length})</h2>
          {brokers.length === 0 ? (
            <p className="text-sm text-textSecondary">No brokers are assigned to this dealer.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Name', 'Email', 'Code', 'Total Bids', 'Win Rate'].map((h) => (
                      <th
                        key={h}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {brokers.map((broker) => (
                    <tr key={broker.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link href={`/brokers/${broker.id}`} className="text-gold hover:underline">
                          {broker.user.name}
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {broker.user.email}
                      </td>
                      <td className="border-b border-border px-3 py-3 font-mono text-textSecondary">
                        {broker.brokerCode}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {broker.performance.totalBids}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {(broker.performance.winRate * 100).toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Recent Bids */}
        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Recent Bids</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">No bids found for this dealer.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Amount', 'Status', 'Vehicle ID', 'Broker ID', 'Date'].map((h) => (
                      <th
                        key={h}
                        className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bids.map((bid) => (
                    <tr key={bid.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        <Link href={`/bids/${bid.id}`} className="text-gold hover:underline">
                          {usd.format(Number(bid.amount))}
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={bid.status} tone={statusToneMap[bid.status]} />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        <Link
                          href={`/vehicles/${bid.vehicleId}`}
                          className="text-gold hover:underline"
                        >
                          {bid.vehicleId.slice(0, 8)}...
                        </Link>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.brokerId.slice(0, 8)}...
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {formatDate.format(new Date(bid.createdAt))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      {editingMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-lg p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-textPrimary">Edit Team Member</h2>
                <p className="text-sm text-textSecondary">
                  Update contact details or reset the password for {editingMember.name}.
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditingMember(null)}>
                Cancel
              </Button>
            </div>
            <form className="space-y-4" onSubmit={updateTeamMember}>
              <Input
                aria-label="Full name"
                value={memberForm.name}
                onChange={(event) =>
                  setMemberForm((current) => ({ ...current, name: event.target.value }))
                }
                required
              />
              <Input
                aria-label="Email"
                type="email"
                value={memberForm.email}
                onChange={(event) =>
                  setMemberForm((current) => ({ ...current, email: event.target.value }))
                }
                required
              />
              <Input
                aria-label="New password"
                type="password"
                placeholder="New password (leave blank to keep current)"
                value={memberForm.password}
                onChange={(event) =>
                  setMemberForm((current) => ({ ...current, password: event.target.value }))
                }
                minLength={memberForm.password ? 8 : undefined}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingMember(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingMemberId === editingMember.id}>
                  {savingMemberId === editingMember.id ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Save Member
                </Button>
              </div>
            </form>
          </Card>
        </div>
      ) : null}
    </AppShell>
  );
}
