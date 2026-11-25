'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Eye, Gavel, Heart, Trash2, UserRound, X } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { FullscreenImageGallery } from '@/components/shared/fullscreen-image-gallery';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/ui/toast-provider';
import type { LotWatchlistItem } from '@/shared/types';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const UNDO_DURATION_MS = 5000;

type TrackedWatchlistItem = {
  id: string;
  vehicleId: string;
  notes: string | null;
  vehicle: {
    id: string;
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
    location: string | null;
    damage: string | null;
    estimatedValue: number | null;
    imageUrl: string | null;
    broker: { user: { name: string } } | null;
    customer: { user: { name: string } } | null;
  };
};

export default function WatchlistPage() {
  const router = useRouter();
  const { showToast, undoToast } = useToast();
  const user = useAuthStore((state) => state.user);
  const role = user?.role;
  const isAdmin = role === 'admin';
  const isDealer = role === 'dealer';
  const [scope, setScope] = useState<'mine' | 'all'>(isAdmin ? 'all' : 'mine');
  const [view, setView] = useState<'copart' | 'tracked'>('copart');
  const [query, setQuery] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [items, setItems] = useState<LotWatchlistItem[]>([]);
  const [preBidItem, setPreBidItem] = useState<LotWatchlistItem | null>(null);
  const [preBidAmount, setPreBidAmount] = useState('');
  const [submittingPreBid, setSubmittingPreBid] = useState(false);

  useEffect(() => {
    if (!isAdmin) {
      setScope('mine');
    }
  }, [isAdmin]);

  const watchlistUrl = scope === 'all' ? '/vehicles/watchlist?scope=all' : '/vehicles/watchlist';
  const { data, loading, error } = useGet<LotWatchlistItem[]>(watchlistUrl);
  const {
    data: trackedData,
    loading: trackedLoading,
    error: trackedError,
  } = useGet<TrackedWatchlistItem[]>(isDealer ? '/broker-workspace/watchlist/dealer' : null);

  useEffect(() => {
    if (data) {
      setItems(data);
    }
  }, [data]);

  const trackedItems = trackedData ?? [];

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();

    if (!needle) {
      return items;
    }

    return items.filter((item) => {
      const haystack = [
        item.lotNumber,
        item.saleTitle,
        item.make,
        item.model,
        item.location,
        item.damage,
        item.user.name,
        item.user.email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(needle);
    });
  }, [items, query]);

  const onRemove = async (item: LotWatchlistItem) => {
    setRemovingId(item.id);
    setItems((current) => current.filter((entry) => entry.id !== item.id));

    const cancelled = { current: false };

    undoToast({
      title: 'Removed from watchlist',
      description: `Lot ${item.lotNumber} was removed.`,
      duration: UNDO_DURATION_MS,
      onUndo: () => {
        cancelled.current = true;
        setItems((current) => {
          const exists = current.some((entry) => entry.id === item.id);
          return exists ? current : [item, ...current];
        });
      },
    });

    setTimeout(async () => {
      if (cancelled.current) {
        setRemovingId(null);
        return;
      }

      try {
        await deleteRequest<{ removed: true }>(
          `/vehicles/watchlist/${encodeURIComponent(item.lotNumber)}?platform=${item.platform}`,
        );
      } catch (removeError) {
        const message =
          removeError instanceof Error
            ? removeError.message
            : 'Unable to remove this lot from the watchlist.';
        setItems((current) => {
          const exists = current.some((entry) => entry.id === item.id);
          return exists ? current : [item, ...current];
        });
        showToast({ title: 'Remove failed', description: message, variant: 'error' });
      } finally {
        setRemovingId(null);
      }
    }, UNDO_DURATION_MS);
  };

  const submitPreBid = async () => {
    if (!preBidItem) return;

    const amount = Number(preBidAmount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast({
        title: 'Enter a valid amount',
        description: 'Use a positive maximum bid before submitting.',
        variant: 'error',
      });
      return;
    }

    setSubmittingPreBid(true);
    try {
      const imported = await post<{ vehicleId: string }, { lotInput: string }>(
        '/vehicles/import/copart-lot',
        { lotInput: preBidItem.lotNumber },
      );
      await post('/bids', { vehicleId: imported.vehicleId, amount, source: 'desk' });
      setPreBidItem(null);
      setPreBidAmount('');
      showToast({
        title: 'Pre-bid submitted',
        description: `Lot ${preBidItem.lotNumber} is now tracked with a $${amount.toLocaleString('en-US')} pre-bid ceiling.`,
        variant: 'success',
      });
      router.push('/bids');
    } catch (preBidError) {
      showToast({
        title: 'Pre-bid failed',
        description:
          preBidError instanceof Error ? preBidError.message : 'Unable to submit this pre-bid.',
        variant: 'error',
      });
    } finally {
      setSubmittingPreBid(false);
    }
  };

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Watchlist"
          description={
            view === 'tracked'
              ? 'Review vehicle watchlists tracked by brokers and customers across your dealership.'
              : isAdmin && scope === 'all'
                ? 'Review every saved Copart lot across admin, dealer, and broker accounts.'
                : 'Keep track of the public Copart lots you saved from the vehicle search.'
          }
        />

        {isDealer ? (
          <div className="inline-flex rounded-lg border border-border bg-card p-1">
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-sm font-medium ${view === 'copart' ? 'bg-gold/15 text-gold' : 'text-textSecondary hover:text-textPrimary'}`}
              onClick={() => setView('copart')}
            >
              Saved Copart Lots
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-sm font-medium ${view === 'tracked' ? 'bg-gold/15 text-gold' : 'text-textSecondary hover:text-textPrimary'}`}
              onClick={() => setView('tracked')}
            >
              Tracked Inventory
            </button>
          </div>
        ) : null}

        {view === 'copart' ? (
          <Card className="space-y-4 p-4 sm:p-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-textPrimary">Saved public lots</p>
                <p className="text-sm text-textSecondary">
                  {isDealer
                    ? 'See every saved lot associated with auction accounts you own.'
                    : 'Each broker keeps a personal lot watchlist. Admins can switch to a full cross-account view here.'}
                </p>
              </div>
              <div className="grid w-full gap-3 sm:grid-cols-2 lg:max-w-3xl">
                <Input
                  placeholder="Search lot number, title, owner, location..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {isAdmin ? (
                  <FilterSelect
                    label="Watchlist scope"
                    value={scope}
                    onChange={(event) => setScope(event.target.value as 'mine' | 'all')}
                  >
                    <option value="all">All watchlists</option>
                    <option value="mine">My watchlist</option>
                  </FilterSelect>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}

        {view === 'tracked' && isDealer ? (
          <>
            {trackedLoading ? <PageSkeleton cards={3} rows={4} /> : null}
            {trackedError ? (
              <ApiFallback title="Unable to load tracked inventory" message={trackedError} />
            ) : null}
            {!trackedLoading && !trackedError && trackedItems.length === 0 ? (
              <Card className="p-10 text-center text-sm text-textSecondary">
                No broker or customer tracked inventory is available for this dealership.
              </Card>
            ) : null}
            {trackedItems.length > 0 ? (
              <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
                {trackedItems.map((item) => {
                  const title =
                    [item.vehicle.year, item.vehicle.make, item.vehicle.model]
                      .filter(Boolean)
                      .join(' ') || `Lot ${item.vehicle.lotNumber}`;
                  return (
                    <Card key={item.id} className="space-y-4 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Badge tone="default">Lot #{item.vehicle.lotNumber}</Badge>
                          <h2 className="mt-2 text-lg font-semibold text-textPrimary">{title}</h2>
                          <p className="mt-1 text-sm text-textSecondary">
                            {item.vehicle.location ?? 'Location unavailable'}
                          </p>
                        </div>
                        {item.vehicle.imageUrl ? (
                          <img
                            src={item.vehicle.imageUrl}
                            alt=""
                            className="h-16 w-24 rounded-md object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-textSecondary">Damage</p>
                          <p>{item.vehicle.damage ?? '—'}</p>
                        </div>
                        <div>
                          <p className="text-textSecondary">Est. Value</p>
                          <p>
                            {item.vehicle.estimatedValue != null
                              ? usd.format(item.vehicle.estimatedValue)
                              : '—'}
                          </p>
                        </div>
                      </div>
                      <div className="border-t border-border pt-3 text-xs text-textSecondary">
                        <p>Broker: {item.vehicle.broker?.user.name ?? 'Unassigned'}</p>
                        <p className="mt-1">
                          Customer: {item.vehicle.customer?.user.name ?? 'Unassigned'}
                        </p>
                        {item.notes ? <p className="mt-2">{item.notes}</p> : null}
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </>
        ) : null}

        {view === 'copart' && loading && !data ? <PageSkeleton cards={3} rows={4} /> : null}
        {view === 'copart' && error ? (
          <ApiFallback title="Unable to load watchlist" message={error} />
        ) : null}

        {view === 'copart' && !loading && !error && filteredItems.length === 0 ? (
          <Card className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <Heart size={22} className="text-gold" />
            <div>
              <p className="text-base font-semibold text-textPrimary">No saved lots yet</p>
              <p className="text-sm text-textSecondary">
                Save lots from Vehicle Search or the lot detail page to build your watchlist.
              </p>
            </div>
            <Link href="/vehicle-search">
              <Button>Browse Vehicle Search</Button>
            </Link>
          </Card>
        ) : null}

        {view === 'copart' && filteredItems.length ? (
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {filteredItems.map((item) => {
              const vehicleTitle =
                [item.year, item.make, item.model].filter(Boolean).join(' ') ||
                item.saleTitle ||
                `Lot ${item.lotNumber}`;
              const galleryImages = Array.from(
                new Set(
                  [item.imageUrl, ...(item.imageUrls ?? [])].filter((value): value is string =>
                    Boolean(value),
                  ),
                ),
              );

              return (
                <Card key={item.id} className="space-y-4 p-4">
                  <div className="overflow-hidden rounded-lg bg-card">
                    {galleryImages.length ? (
                      <FullscreenImageGallery
                        images={galleryImages}
                        title={item.saleTitle ?? vehicleTitle}
                        vehicleName={vehicleTitle}
                        variant="card"
                        previewClassName="border-border"
                      />
                    ) : (
                      <div className="flex aspect-[16/10] items-center justify-center rounded-lg border border-border text-sm text-textSecondary">
                        No photo available
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="default">Lot #{item.lotNumber}</Badge>
                      <Badge tone="warning">{item.platform.toUpperCase()}</Badge>
                    </div>
                    <h2 className="text-lg font-semibold text-textPrimary">{vehicleTitle}</h2>
                    <p className="text-sm text-textSecondary">
                      {item.location ?? 'Location unavailable'}
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Damage
                      </p>
                      <p className="mt-1 text-sm text-textPrimary">{item.damage ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Title
                      </p>
                      <p className="mt-1 text-sm text-textPrimary">{item.titleCode ?? '—'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Est. Value
                      </p>
                      <p className="mt-1 text-sm text-textPrimary">
                        {item.estimatedValue != null ? usd.format(item.estimatedValue) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Saved
                      </p>
                      <p className="mt-1 text-sm text-textPrimary">
                        {new Date(item.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                  </div>

                  {isDealer || (isAdmin && scope === 'all') ? (
                    <div className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-textSecondary">
                      <div className="inline-flex items-center gap-2 text-textPrimary">
                        <UserRound size={14} />
                        <span className="font-medium">{item.user.name}</span>
                      </div>
                      <p>
                        {item.user.email} · {item.user.role}
                      </p>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <Link href={`/vehicle-search/${item.lotNumber}`}>
                      <Button className="gap-2">
                        <Eye size={16} />
                        View
                      </Button>
                    </Link>
                    <Button
                      variant="outline"
                      className="gap-2"
                      onClick={() => {
                        setPreBidItem(item);
                        setPreBidAmount('');
                      }}
                    >
                      <Gavel size={16} />
                      Pre-bid
                    </Button>
                    {item.isOwnItem ? (
                      <Button
                        variant="outline"
                        className="gap-2"
                        onClick={() => void onRemove(item)}
                        disabled={removingId === item.id}
                      >
                        <Trash2 size={16} />
                        {removingId === item.id ? 'Removing...' : 'Remove'}
                      </Button>
                    ) : null}
                  </div>
                </Card>
              );
            })}
          </div>
        ) : null}

        {preBidItem ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <Card className="w-full max-w-md space-y-4 p-5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-textPrimary">Submit Pre-bid</h2>
                  <p className="mt-1 text-sm text-textSecondary">Lot #{preBidItem.lotNumber}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 w-9 p-0"
                  onClick={() => setPreBidItem(null)}
                >
                  <X size={18} />
                  <span className="sr-only">Close</span>
                </Button>
              </div>
              <Input
                autoFocus
                inputMode="decimal"
                placeholder="Maximum amount"
                value={preBidAmount}
                onChange={(event) => setPreBidAmount(event.target.value)}
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setPreBidItem(null)}
                  disabled={submittingPreBid}
                >
                  Cancel
                </Button>
                <Button
                  className="gap-2"
                  onClick={() => void submitPreBid()}
                  disabled={submittingPreBid}
                >
                  <Gavel size={16} />
                  {submittingPreBid ? 'Submitting...' : 'Submit Pre-bid'}
                </Button>
              </div>
            </Card>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
