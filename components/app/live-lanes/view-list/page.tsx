'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  ImageIcon,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Card } from '@/components/ui/card';
import { useGet } from '@/hooks/useApi';

type ViewListRow = {
  lotNumber: string;
  lotInfo: string | null;
  vehicleInfo: string | null;
  condition: string | null;
  saleInfo: string | null;
  location: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  titleCode: string | null;
  odometer: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
  primaryUrl: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
};

type ViewListResponse = {
  rowCount: number;
  rows: ViewListRow[];
};

type SortKey = 'default' | 'erv_asc' | 'erv_desc' | 'bid_asc' | 'bid_desc' | 'lot_asc';

const sortOptions: { value: SortKey; label: string }[] = [
  { value: 'default', label: 'Default order' },
  { value: 'erv_desc', label: 'Retail value: High to Low' },
  { value: 'erv_asc', label: 'Retail value: Low to High' },
  { value: 'bid_desc', label: 'Current bid: High to Low' },
  { value: 'bid_asc', label: 'Current bid: Low to High' },
  { value: 'lot_asc', label: 'Lot number' },
];

const formatMoney = (value: number | null) =>
  value == null ? '—' : `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

const parseOdometer = (raw: string | null) => {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

export default function ViewListPage() {
  const params = useSearchParams();
  const viewListUrl = params.get('url');
  const accountId = params.get('accountId');
  const [searchTerm, setSearchTerm] = useState('');
  const [locationFilter, setLocationFilter] = useState('all');
  const [damageFilter, setDamageFilter] = useState('all');
  const [makeFilter, setMakeFilter] = useState('all');
  const [titleFilter, setTitleFilter] = useState('all');
  const [minErv, setMinErv] = useState('');
  const [maxErv, setMaxErv] = useState('');
  const [maxBid, setMaxBid] = useState('');
  const [maxOdo, setMaxOdo] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [showFilters, setShowFilters] = useState(false);

  const { data, loading, error } = useGet<ViewListResponse>(
    accountId && viewListUrl
      ? `/auction-accounts/${accountId}/copart-sale-list?url=${encodeURIComponent(viewListUrl)}`
      : null,
  );

  const locationOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.rows ?? [])
            .map((row) => row.location?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.rows],
  );
  const damageOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.rows ?? [])
            .map((row) => row.damage?.trim() || row.condition?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.rows],
  );
  const makeOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.rows ?? [])
            .map((row) => row.make?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.rows],
  );
  const titleOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.rows ?? [])
            .map((row) => row.titleCode?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.rows],
  );

  const filteredRows = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const minErvNum = minErv ? parseFloat(minErv) : null;
    const maxErvNum = maxErv ? parseFloat(maxErv) : null;
    const maxBidNum = maxBid ? parseFloat(maxBid) : null;
    const maxOdoNum = maxOdo ? parseFloat(maxOdo) * 1000 : null;

    const filtered = (data?.rows ?? []).filter((row) => {
      const rowDamage = row.damage?.trim() || row.condition?.trim() || null;
      if (query) {
        const haystack = [
          row.lotNumber,
          row.vehicleInfo,
          row.make,
          row.model,
          row.location,
          row.saleInfo,
          row.lotInfo,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(query)) {
          return false;
        }
      }

      if (locationFilter !== 'all' && row.location?.trim() !== locationFilter) return false;
      if (damageFilter !== 'all' && rowDamage !== damageFilter) return false;
      if (makeFilter !== 'all' && row.make?.trim() !== makeFilter) return false;
      if (titleFilter !== 'all' && row.titleCode?.trim() !== titleFilter) return false;
      if (minErvNum !== null && (row.estimatedRetailValue ?? 0) < minErvNum) return false;
      if (maxErvNum !== null && (row.estimatedRetailValue ?? Number.POSITIVE_INFINITY) > maxErvNum)
        return false;
      if (maxBidNum !== null && (row.currentBid ?? Number.POSITIVE_INFINITY) > maxBidNum)
        return false;
      if (
        maxOdoNum !== null &&
        (parseOdometer(row.odometer) ?? Number.POSITIVE_INFINITY) > maxOdoNum
      )
        return false;
      return true;
    });

    switch (sortKey) {
      case 'erv_desc':
        return [...filtered].sort(
          (left, right) => (right.estimatedRetailValue ?? 0) - (left.estimatedRetailValue ?? 0),
        );
      case 'erv_asc':
        return [...filtered].sort(
          (left, right) => (left.estimatedRetailValue ?? 0) - (right.estimatedRetailValue ?? 0),
        );
      case 'bid_desc':
        return [...filtered].sort(
          (left, right) => (right.currentBid ?? 0) - (left.currentBid ?? 0),
        );
      case 'bid_asc':
        return [...filtered].sort(
          (left, right) => (left.currentBid ?? 0) - (right.currentBid ?? 0),
        );
      case 'lot_asc':
        return [...filtered].sort((left, right) => left.lotNumber.localeCompare(right.lotNumber));
      default:
        return filtered;
    }
  }, [
    damageFilter,
    data?.rows,
    locationFilter,
    makeFilter,
    maxBid,
    maxErv,
    maxOdo,
    minErv,
    searchTerm,
    sortKey,
    titleFilter,
  ]);

  const activeFilters = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (searchTerm.trim())
      chips.push({
        key: 'search',
        label: `Search: ${searchTerm.trim()}`,
        clear: () => setSearchTerm(''),
      });
    if (locationFilter !== 'all')
      chips.push({
        key: 'location',
        label: `Location: ${locationFilter}`,
        clear: () => setLocationFilter('all'),
      });
    if (damageFilter !== 'all')
      chips.push({
        key: 'damage',
        label: `Damage: ${damageFilter}`,
        clear: () => setDamageFilter('all'),
      });
    if (makeFilter !== 'all')
      chips.push({ key: 'make', label: `Make: ${makeFilter}`, clear: () => setMakeFilter('all') });
    if (titleFilter !== 'all')
      chips.push({
        key: 'title',
        label: `Title: ${titleFilter}`,
        clear: () => setTitleFilter('all'),
      });
    if (minErv)
      chips.push({ key: 'minErv', label: `Min retail: $${minErv}`, clear: () => setMinErv('') });
    if (maxErv)
      chips.push({ key: 'maxErv', label: `Max retail: $${maxErv}`, clear: () => setMaxErv('') });
    if (maxBid)
      chips.push({ key: 'maxBid', label: `Max bid: $${maxBid}`, clear: () => setMaxBid('') });
    if (maxOdo)
      chips.push({
        key: 'maxOdo',
        label: `Max odometer: ${maxOdo}k mi`,
        clear: () => setMaxOdo(''),
      });
    return chips;
  }, [
    damageFilter,
    locationFilter,
    makeFilter,
    maxBid,
    maxErv,
    maxOdo,
    minErv,
    searchTerm,
    titleFilter,
  ]);

  const clearAllFilters = () => {
    setSearchTerm('');
    setLocationFilter('all');
    setDamageFilter('all');
    setMakeFilter('all');
    setTitleFilter('all');
    setMinErv('');
    setMaxErv('');
    setMaxBid('');
    setMaxOdo('');
  };

  const retailValues = filteredRows
    .map((row) => row.estimatedRetailValue)
    .filter((value): value is number => value !== null);
  const highestBid = filteredRows.reduce(
    (highest, row) => Math.max(highest, row.currentBid ?? 0),
    0,
  );

  return (
    <AppShell>
      <section className="space-y-6">
        <PageHeader
          title="Auction View List"
          description="Scraped Copart sale list with search-style filtering, sorting, and the full paginated result set."
          breadcrumbs={[{ label: 'Live Lanes', href: '/live-lanes' }, { label: 'View List' }]}
        />

        {!viewListUrl || !accountId ? (
          <Card className="border-danger/30 bg-danger/5 p-5">
            <p className="text-danger flex items-center gap-2 text-sm">
              <AlertCircle className="h-4 w-4" />
              Missing view list URL or account ID in the navigation.
            </p>
          </Card>
        ) : loading ? (
          <PageSkeleton cards={3} rows={6} />
        ) : error ? (
          <ApiFallback title="Unable to load sale list" message={error} />
        ) : data ? (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-4">
              <Card className="p-5">
                <p className="text-sm text-textSecondary">Scraped rows</p>
                <p className="mt-2 text-3xl font-semibold text-textPrimary">{data.rows.length}</p>
                <p className="mt-1 text-xs text-textSecondary">
                  Full paginated scrape count captured for this Copart view.
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-sm text-textSecondary">Filtered rows</p>
                <p className="mt-2 text-3xl font-semibold text-textPrimary">
                  {filteredRows.length}
                </p>
                <p className="mt-1 text-xs text-textSecondary">
                  Live result count after search, filters, and sorting.
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-sm text-textSecondary">Retail range</p>
                <p className="mt-2 text-lg font-semibold text-textPrimary">
                  {retailValues.length > 0
                    ? `${formatMoney(Math.min(...retailValues))} - ${formatMoney(Math.max(...retailValues))}`
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-textSecondary">
                  Estimated retail values visible in the current filtered set.
                </p>
              </Card>
              <Card className="p-5">
                <p className="text-sm text-textSecondary">Highest bid</p>
                <p className="mt-2 text-3xl font-semibold text-textPrimary">
                  {highestBid > 0 ? formatMoney(highestBid) : '—'}
                </p>
                <p className="mt-1 text-xs text-textSecondary">
                  Top current bid across the filtered result set.
                </p>
              </Card>
            </div>

            <Card className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-textPrimary">
                    {filteredRows.length} {filteredRows.length === 1 ? 'lot' : 'lots'}
                    {filteredRows.length !== data.rows.length
                      ? ` (filtered from ${data.rows.length})`
                      : ''}
                  </p>
                  <p className="text-xs text-textSecondary">
                    Scraper detected {data.rowCount || data.rows.length} total Copart rows for this
                    sale list.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex h-10 min-w-[220px] items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-textSecondary">
                    <Search size={14} />
                    <input
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Search by lot, make, model, or location"
                      className="w-full bg-transparent text-textPrimary outline-none placeholder:text-textSecondary"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowFilters((value) => !value)}
                    className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm transition-colors ${
                      showFilters
                        ? 'border-gold/50 bg-gold/10 text-gold'
                        : 'border-border text-textSecondary hover:border-gold/30 hover:text-textPrimary'
                    }`}
                  >
                    <SlidersHorizontal size={14} />
                    Filters
                    {activeFilters.length > 0 ? (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-black">
                        {activeFilters.length}
                      </span>
                    ) : null}
                    {showFilters ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <ArrowDownUp size={14} className="text-textSecondary" />
                    <select
                      value={sortKey}
                      onChange={(event) => setSortKey(event.target.value as SortKey)}
                      className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold/50"
                    >
                      {sortOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {showFilters ? (
                <Card className="p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-textPrimary">
                      <Filter size={14} /> Advanced Filters
                    </p>
                    {activeFilters.length > 0 ? (
                      <button
                        type="button"
                        onClick={clearAllFilters}
                        className="text-xs text-textSecondary underline hover:text-textPrimary"
                      >
                        Clear all
                      </button>
                    ) : null}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <FilterSelect
                      label="Location"
                      value={locationFilter}
                      onChange={(event) => setLocationFilter(event.target.value)}
                    >
                      <option value="all">All locations</option>
                      {locationOptions.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </FilterSelect>

                    <FilterSelect
                      label="Damage type"
                      value={damageFilter}
                      onChange={(event) => setDamageFilter(event.target.value)}
                    >
                      <option value="all">All damage types</option>
                      {damageOptions.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </FilterSelect>

                    <FilterSelect
                      label="Make"
                      value={makeFilter}
                      onChange={(event) => setMakeFilter(event.target.value)}
                    >
                      <option value="all">All makes</option>
                      {makeOptions.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </FilterSelect>

                    <FilterSelect
                      label="Title type"
                      value={titleFilter}
                      onChange={(event) => setTitleFilter(event.target.value)}
                    >
                      <option value="all">All titles</option>
                      {titleOptions.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </FilterSelect>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Min retail value ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={minErv}
                        onChange={(event) => setMinErv(event.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold/50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Max retail value ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={maxErv}
                        onChange={(event) => setMaxErv(event.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold/50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Max current bid ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={maxBid}
                        onChange={(event) => setMaxBid(event.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold/50"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold uppercase tracking-wider text-textSecondary">
                        Max odometer (k miles)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={maxOdo}
                        onChange={(event) => setMaxOdo(event.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus:outline-none focus:ring-2 focus:ring-gold/50"
                      />
                    </div>
                  </div>
                </Card>
              ) : null}

              {activeFilters.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {activeFilters.map((chip) => (
                    <span
                      key={chip.key}
                      className="flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-xs text-textPrimary"
                    >
                      {chip.label}
                      <button
                        type="button"
                        onClick={chip.clear}
                        className="text-textSecondary hover:text-textPrimary"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              {data.rows.length === 0 ? (
                <div className="flex items-center gap-3 rounded-md border border-border bg-card px-4 py-3 text-sm text-textSecondary">
                  <AlertCircle size={15} />
                  Copart returned an empty sale list for this URL.
                </div>
              ) : filteredRows.length === 0 ? (
                <div className="flex items-center gap-3 rounded-md border border-border bg-card px-4 py-3 text-sm text-textSecondary">
                  <Filter size={15} />
                  No lots match the active filters.
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="underline hover:text-textPrimary"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1240px] border-separate border-spacing-0 text-left text-sm">
                    <thead>
                      <tr>
                        {[
                          'Photo',
                          'Lot',
                          'Vehicle',
                          'Location / Sale',
                          'Condition',
                          'Title / Odometer',
                          'Retail',
                          'Current Bid',
                          'Actions',
                        ].map((header) => (
                          <th
                            key={header}
                            className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row, index) => (
                        <tr
                          key={`${row.lotNumber}-${index}`}
                          className="transition-colors hover:bg-background/70"
                        >
                          <td className="border-b border-border px-3 py-3 align-top">
                            {row.imageUrl ? (
                              <Link
                                href={`/vehicle-search/${row.lotNumber}`}
                                className="block overflow-hidden rounded-lg border border-border bg-card"
                              >
                                <img
                                  src={row.imageUrl}
                                  alt={row.vehicleInfo || `Lot ${row.lotNumber}`}
                                  className="h-16 w-24 object-cover transition-transform duration-200 hover:scale-[1.03]"
                                  loading="lazy"
                                />
                              </Link>
                            ) : (
                              <div className="flex h-16 w-24 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background text-[11px] text-textSecondary">
                                <ImageIcon size={16} className="mb-1" />
                                No photo
                              </div>
                            )}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top text-sm">
                            <div className="font-mono text-xs text-textPrimary">
                              {row.lotNumber}
                            </div>
                            {row.lotInfo && row.lotInfo !== row.lotNumber ? (
                              <div className="mt-1 whitespace-pre-wrap text-xs text-textSecondary">
                                {row.lotInfo}
                              </div>
                            ) : null}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top">
                            <div className="whitespace-pre-wrap text-sm font-medium text-textPrimary">
                              {row.vehicleInfo ||
                                [row.year, row.make, row.model].filter(Boolean).join(' ') ||
                                '—'}
                            </div>
                            {row.make || row.model ? (
                              <div className="mt-1 text-xs text-textSecondary">
                                {[row.year, row.make, row.model].filter(Boolean).join(' ')}
                              </div>
                            ) : null}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top text-xs text-textSecondary">
                            <div>{row.location || '—'}</div>
                            {row.saleInfo ? (
                              <div className="mt-1 whitespace-pre-wrap">{row.saleInfo}</div>
                            ) : null}
                          </td>
                          <td className="whitespace-pre-wrap border-b border-border px-3 py-3 align-top text-xs text-textSecondary">
                            {row.condition || row.damage || '—'}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top text-xs text-textSecondary">
                            <div>{row.titleCode || '—'}</div>
                            {row.odometer ? <div className="mt-1">{row.odometer}</div> : null}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top font-medium text-textPrimary">
                            {formatMoney(row.estimatedRetailValue)}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top font-medium text-textPrimary">
                            {formatMoney(row.currentBid)}
                          </td>
                          <td className="border-b border-border px-3 py-3 align-top">
                            <div className="flex flex-col items-start gap-2">
                              <Link
                                href={`/vehicle-search/${row.lotNumber}`}
                                className="text-xs font-medium text-gold hover:underline"
                              >
                                Open lot detail
                              </Link>
                              {row.sourceUrl ? (
                                <a
                                  href={row.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-textSecondary hover:text-textPrimary"
                                >
                                  <ExternalLink size={12} />
                                  Copart
                                </a>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}
