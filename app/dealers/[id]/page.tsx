'use client';

import Link from 'next/link';
import { FormEvent, use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import {
  Building2,
  CarFront,
  CreditCard,
  Gavel,
  Loader2,
  Pencil,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SegmentedTabs, type SegmentedTab } from '@/components/ui/segmented-tabs';
import { useGet } from '@/hooks/useApi';
import { patch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/ui/toast-provider';
import type {
  Dealer,
  BrokerListItem,
  Bid,
  PaginatedResponse,
  BidStatus,
  Purchase,
  PurchaseListResponse,
  Vehicle,
} from '@/shared/types';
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

type DealerViewTab = 'overview' | 'accounts' | 'team' | 'brokers' | 'won-lots' | 'bids';

export default function DealerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);
  const canManageTeam = currentUser?.role === 'admin' || currentUser?.role === 'dealer';
  const { data: dealer, loading, error, errorInfo } = useGet<Dealer>(`/dealers/${id}`);
  const { data: teamResponse, error: teamError } = useGet<DealerTeamMember[]>(
    canManageTeam ? `/dealers/${id}/users` : null,
  );
  const { data: brokersData } = useGet<PaginatedResponse<BrokerListItem>>(
    `/brokers?dealerId=${id}&limit=50&offset=0`,
  );
  const { data: bidsData } = useGet<PaginatedResponse<Bid>>(
    `/bids?dealerId=${id}&limit=20&offset=0`,
  );
  const { data: wonBidsData } = useGet<PaginatedResponse<Bid>>(
    `/bids?dealerId=${id}&status=won&limit=1&offset=0`,
  );
  const { data: wonLotsData } = useGet<PaginatedResponse<Vehicle>>(
    `/vehicles?dealerId=${id}&status=won&limit=20&offset=0`,
  );
  const { data: purchasesData } = useGet<PurchaseListResponse>(
    `/purchases?dealerId=${id}&includeSummary=true&limit=20&offset=0`,
  );
  const [teamMembers, setTeamMembers] = useState<DealerTeamMember[]>([]);
  const [editingMember, setEditingMember] = useState<DealerTeamMember | null>(null);
  const [memberForm, setMemberForm] = useState({ name: '', email: '', password: '' });
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DealerViewTab>('overview');

  useEffect(() => {
    setTeamMembers(teamResponse ?? []);
  }, [teamResponse]);

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  if (!loading && errorInfo?.status === 404) notFound();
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
  const wonLots = wonLotsData?.data ?? [];
  const purchases = purchasesData?.data ?? [];
  const totalBids = bidsData?.total ?? bids.length;
  const totalWonLots = wonLotsData?.total ?? wonLots.length;
  const totalWonBids = wonBidsData?.total ?? bids.filter((b) => b.status === 'won').length;
  const purchaseTotal =
    purchasesData?.summary?.totalRevenue ??
    purchases.reduce((sum, purchase) => sum + Number(purchase.totalCost), 0);

  const tabs: SegmentedTab[] = [
    { id: 'overview', label: 'Overview', icon: <Building2 size={14} /> },
    {
      id: 'accounts',
      label: 'Accounts',
      icon: <CreditCard size={14} />,
      count: dealer.auctionAccounts.length,
    },
    {
      id: 'team',
      label: 'Team',
      icon: <ShieldCheck size={14} />,
      count: teamMembers.length,
    },
    { id: 'brokers', label: 'Brokers', icon: <Users size={14} />, count: brokers.length },
    { id: 'won-lots', label: 'Won Lots', icon: <CarFront size={14} />, count: totalWonLots },
    { id: 'bids', label: 'Bids', icon: <Gavel size={14} />, count: totalBids },
  ];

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
                <p className="text-sm text-textSecondary">Total Bids</p>
                <p className="text-2xl font-semibold">{totalBids}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <TrendingUp size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Won Bids</p>
                <p className="text-2xl font-semibold">{totalWonBids}</p>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <CreditCard size={18} className="text-gold" />
              <div>
                <p className="text-sm text-textSecondary">Won Lot Value</p>
                <p className="text-2xl font-semibold">{usd.format(purchaseTotal)}</p>
              </div>
            </div>
          </Card>
        </div>

        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={(value) => setActiveTab(value as DealerViewTab)}
          ariaLabel="Dealer details tabs"
        />

        {activeTab === 'overview' ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Dealer Overview</h2>
                <p className="text-sm text-textSecondary">
                  Core profile, ownership, and performance snapshot for this dealership.
                </p>
              </div>
              <span className="text-sm text-textSecondary">Dealer record</span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-sm text-textSecondary">Dealer ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{dealer.id}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Dealer Name</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{dealer.name}</p>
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
              <div>
                <p className="text-sm text-textSecondary">Linked Accounts</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {dealer.auctionAccounts.length}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Active Brokers</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{brokers.length}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Won Lots</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{totalWonLots}</p>
              </div>
            </div>
          </Card>
        ) : null}

        {activeTab === 'accounts' ? (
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
        ) : null}

        {activeTab === 'team' && canManageTeam ? (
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

        {activeTab === 'brokers' ? (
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
                          <Link
                            href={`/brokers/${broker.id}`}
                            className="text-gold hover:underline"
                          >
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
        ) : null}

        {activeTab === 'won-lots' ? (
          <Card className="p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Won Lots</h2>
                <p className="text-sm text-textSecondary">
                  Vehicles won by this dealership and their recorded purchase status.
                </p>
              </div>
              <span className="text-sm text-textSecondary">{wonLots.length} total</span>
            </div>
            {wonLots.length === 0 ? (
              <p className="text-sm text-textSecondary">No won lots found for this dealer.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-sm">
                  <thead>
                    <tr>
                      {['Lot', 'Vehicle', 'Platform', 'Status', 'Purchase Total', 'Won On'].map(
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
                    {wonLots.map((vehicle) => (
                      <tr key={vehicle.id} className="transition-colors hover:bg-background/70">
                        <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                          <Link
                            href={`/vehicles/${vehicle.id}`}
                            className="text-gold hover:underline"
                          >
                            {vehicle.lotNumber}
                          </Link>
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
                            'Vehicle record'}
                        </td>
                        <td className="border-b border-border px-3 py-3 uppercase text-textSecondary">
                          {vehicle.platform}
                        </td>
                        <td className="border-b border-border px-3 py-3">
                          <StatusBadge label={vehicle.status} tone="success" />
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {vehicle.purchase
                            ? usd.format(Number(vehicle.purchase.totalCost))
                            : 'Pending'}
                        </td>
                        <td className="border-b border-border px-3 py-3 text-textSecondary">
                          {formatDate.format(new Date(vehicle.createdAt))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ) : null}

        {activeTab === 'bids' ? (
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
        ) : null}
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
