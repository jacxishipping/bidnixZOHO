'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Heart, MapPin, Search } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { FilterSelect } from '@/components/shared/filter-select';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/ui/toast-provider';
import type { LotWatchlistItem } from '@/shared/types';

type CopartPublicSearchResult = {
  lotNumber: string;
  title: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  location: string | null;
  saleInfo: string | null;
  titleType: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
};

type CopartPublicSearchResponse = {
  query: string;
  searchResultsLabel: string | null;
  results: CopartPublicSearchResult[];
};

type SaveLotWatchlistPayload = {
  lotNumber: string;
  platform: 'copart';
  sourceUrl: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  imageUrl: string | null;
  imageUrls: string[];
  saleTitle: string | null;
};

const formatMoney = (value: number | null) =>
  value == null ? null : `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

export default function VehicleSearchPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [draftQuery, setDraftQuery] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [locationFilter, setLocationFilter] = useState('all');
  const [damageFilter, setDamageFilter] = useState('all');
  const [titleFilter, setTitleFilter] = useState('all');
  const [savedLotKeys, setSavedLotKeys] = useState<string[]>([]);
  const [savingLotKey, setSavingLotKey] = useState<string | null>(null);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const isAuthenticated = Boolean(user && token);
  const canManageWatchlist = user?.role === 'admin' || user?.role === 'dealer' || user?.role === 'broker';

  const searchUrl = useMemo(() => {
    const query = activeQuery.trim();

    if (query.length < 2) {
      return null;
    }

    return `/public/vehicles/copart-search?query=${encodeURIComponent(query)}&limit=24`;
  }, [activeQuery]);

  const { data, loading, error } = useGet<CopartPublicSearchResponse>(searchUrl);
  const { data: watchlistData } = useGet<LotWatchlistItem[]>(canManageWatchlist ? '/vehicles/watchlist' : null);

  useEffect(() => {
    if (watchlistData) {
      setSavedLotKeys(watchlistData.map((item) => `${item.platform}:${item.lotNumber}`));
    }
  }, [watchlistData]);

  const locationOptions = useMemo(
    () => Array.from(new Set((data?.results ?? []).map((result) => result.location?.trim()).filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right)),
    [data?.results]
  );

  const damageOptions = useMemo(
    () => Array.from(new Set((data?.results ?? []).map((result) => result.damage?.trim()).filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right)),
    [data?.results]
  );

  const titleOptions = useMemo(
    () => Array.from(new Set((data?.results ?? []).map((result) => result.titleType?.trim()).filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right)),
    [data?.results]
  );

  const filteredResults = useMemo(() => {
    return (data?.results ?? []).filter((result) => {
      if (locationFilter !== 'all' && result.location?.trim() !== locationFilter) {
        return false;
      }

      if (damageFilter !== 'all' && result.damage?.trim() !== damageFilter) {
        return false;
      }

      if (titleFilter !== 'all' && result.titleType?.trim() !== titleFilter) {
        return false;
      }

      return true;
    });
  }, [damageFilter, data?.results, locationFilter, titleFilter]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextQuery = draftQuery.trim();

    if (nextQuery.length < 2) {
      return;
    }

    setLocationFilter('all');
    setDamageFilter('all');
    setTitleFilter('all');
    setActiveQuery(nextQuery);
  };

  const hasSearch = activeQuery.trim().length >= 2;

  const onSaveLot = async (result: CopartPublicSearchResult) => {
    if (!isAuthenticated) {
      showToast({
        title: 'Sign in required',
        description: 'Sign in as an admin, dealer, or broker to save lots to your watchlist.',
        variant: 'info',
      });
      router.push('/login');
      return;
    }

    if (!canManageWatchlist) {
      showToast({
        title: 'Watchlist unavailable',
        description: 'Watchlists are available for admin, dealer, and broker accounts.',
        variant: 'error',
      });
      return;
    }

    const lotKey = `copart:${result.lotNumber}`;

    if (savedLotKeys.includes(lotKey)) {
      return;
    }

    setSavingLotKey(lotKey);

    try {
      await post<LotWatchlistItem, SaveLotWatchlistPayload>('/vehicles/watchlist', {
        lotNumber: result.lotNumber,
        platform: 'copart',
        sourceUrl: result.sourceUrl,
        location: result.location,
        titleCode: result.titleType,
        damage: result.damage,
        odometer: result.odometer,
        estimatedValue: result.estimatedRetailValue,
        imageUrl: result.imageUrl,
        imageUrls: result.imageUrl ? [result.imageUrl] : [],
        saleTitle: result.title,
      });
      setSavedLotKeys((current) => (current.includes(lotKey) ? current : [...current, lotKey]));
      showToast({
        title: 'Saved to watchlist',
        description: `Lot ${result.lotNumber} was added to your watchlist.`,
        variant: 'success',
      });
    } catch (saveError) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to save this lot.';
      showToast({ title: 'Save failed', description: message, variant: 'error' });
    } finally {
      setSavingLotKey(null);
    }
  };

  const content = (
    <section className="space-y-6">
      <PageHeader
        title="Vehicle Search"
        description={
          isAuthenticated
            ? 'Search global Copart inventory from inside the admin panel. This search is separate from purchased inventory and saved lots.'
            : 'Search global Copart inventory by make, model, lot number, VIN keywords, or damage terms.'
        }
      />

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-textPrimary">Search Copart inventory</p>
            <p className="text-sm text-textSecondary">
              Run a global Copart search and open matching lots inside your workspace. Use the Vehicles page when you already have an exact lot number or Copart URL.
            </p>
          </div>
          <form className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-2xl" onSubmit={onSubmit}>
            <Input
              placeholder="Search Toyota, Camry, 74029845, front end, clean title..."
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
            />
            <Button className="gap-2 sm:min-w-44" type="submit" disabled={draftQuery.trim().length < 2 || loading}>
              <Search size={16} />
              {loading ? 'Searching...' : 'Search Cars'}
            </Button>
          </form>
        </div>
        <p className="text-xs text-textSecondary">
          Try a make, model, lot number, or damage keyword. Open any matching lot inside JX Bidding.
        </p>
      </Card>

      {loading && hasSearch ? <PageSkeleton cards={3} rows={4} /> : null}
      {error && hasSearch && !loading ? <ApiFallback title="Unable to search Copart inventory" message={error} /> : null}

      {!hasSearch ? (
        <p className="text-sm text-textSecondary">Enter at least 2 characters to search Copart inventory.</p>
      ) : null}

      {hasSearch && !loading && !error ? (
        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-textPrimary">Search Results</h2>
              <p className="text-sm text-textSecondary">{data?.searchResultsLabel ?? `Results for “${activeQuery}”`}</p>
            </div>
            <div className="text-sm text-textSecondary">{filteredResults.length} of {data?.results.length ?? 0} lots</div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <FilterSelect label="Filter by location" value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)}>
              <option value="all">All locations</option>
              {locationOptions.map((location) => (
                <option key={location} value={location}>
                  {location}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect label="Filter by damage" value={damageFilter} onChange={(event) => setDamageFilter(event.target.value)}>
              <option value="all">All damage types</option>
              {damageOptions.map((damage) => (
                <option key={damage} value={damage}>
                  {damage}
                </option>
              ))}
            </FilterSelect>

            <FilterSelect label="Filter by title" value={titleFilter} onChange={(event) => setTitleFilter(event.target.value)}>
              <option value="all">All titles</option>
              {titleOptions.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </FilterSelect>
          </div>

          {data && data.results.length === 0 ? (
            <p className="text-sm text-textSecondary">No cars matched your current search. Try a broader make, a lot number, or a different keyword.</p>
          ) : null}

          {data && data.results.length > 0 && filteredResults.length === 0 ? (
            <p className="text-sm text-textSecondary">No cars match the selected filters. Change or clear a filter to see more results.</p>
          ) : null}

          {filteredResults.length ? (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {filteredResults.map((result) => {
                const lotKey = `copart:${result.lotNumber}`;
                const isSaved = savedLotKeys.includes(lotKey);
                const isSaving = savingLotKey === lotKey;

                return (
                  <div key={`${result.lotNumber}-${result.sourceUrl ?? result.title ?? 'lot'}`} className="space-y-4 rounded-xl border border-border bg-background p-4">
                    <div className="overflow-hidden rounded-lg border border-border bg-card">
                      {result.imageUrl ? (
                        <img src={result.imageUrl} alt={result.title ?? `Lot ${result.lotNumber}`} className="aspect-[16/10] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[16/10] items-center justify-center text-sm text-textSecondary">No photo available</div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="default">Lot #{result.lotNumber}</Badge>
                        {result.currentBid != null ? <Badge tone="warning">Current bid {formatMoney(result.currentBid)}</Badge> : null}
                        {isSaved ? <Badge tone="success">Saved</Badge> : null}
                      </div>
                      <h3 className="text-lg font-semibold text-textPrimary">{result.title ?? `Copart Lot ${result.lotNumber}`}</h3>
                      <div className="flex items-center gap-2 text-sm text-textSecondary">
                        <MapPin size={15} />
                        <span>{result.location ?? 'Location pending'}</span>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Retail Value</p>
                        <p className="mt-1 text-sm text-textPrimary">{formatMoney(result.estimatedRetailValue) ?? '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Damage</p>
                        <p className="mt-1 text-sm text-textPrimary">{result.damage ?? '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Odometer</p>
                        <p className="mt-1 text-sm text-textPrimary">{result.odometer ?? '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-textSecondary">Title</p>
                        <p className="mt-1 text-sm text-textPrimary">{result.titleType ?? '—'}</p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <span className="block text-sm text-textSecondary">{result.saleInfo ?? 'Sale details unavailable'}</span>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/vehicle-search/${result.lotNumber}`}>
                          <Button variant="outline">View</Button>
                        </Link>
                        <Button variant="outline" className="gap-2" onClick={() => void onSaveLot(result)} disabled={isSaved || isSaving}>
                          <Heart size={16} />
                          {isSaved ? 'Saved' : isSaving ? 'Saving...' : 'Save'}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </Card>
      ) : null}
    </section>
  );

  if (isAuthenticated) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(217,180,67,0.20),_transparent_32%),linear-gradient(180deg,_#f8fafc_0%,_#eef2f7_100%)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">{content}</div>
    </main>
  );
}