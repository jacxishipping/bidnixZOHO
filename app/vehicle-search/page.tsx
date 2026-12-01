"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowDownUp,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Filter,
  Gauge,
  Gavel,
  Grid3X3,
  Heart,
  LayoutList,
  LogIn,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { ApiFallback } from "@/components/shared/api-fallback";
import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/page-skeleton";
import { FilterSelect } from "@/components/shared/filter-select";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useGet } from "@/hooks/useApi";
import { post } from "@/lib/api";
import { useAuthStore } from "@/store/auth-store";
import { useToast } from "@/components/ui/toast-provider";
import type { LotWatchlistItem } from "@/shared/types";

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
  aiReview?: {
    confidence: number;
    signals: Array<{ severity: "info" | "warning" | "high"; title: string }>;
  };
};

type CopartPublicSearchResponse = {
  query: string;
  searchResultsLabel: string | null;
  results: CopartPublicSearchResult[];
};

type SaveLotWatchlistPayload = {
  lotNumber: string;
  platform: "copart";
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

type SortKey =
  | "default"
  | "erv_asc"
  | "erv_desc"
  | "bid_asc"
  | "bid_desc"
  | "lot_asc";
type ViewMode = "grid" | "list";

const SEARCH_HISTORY_KEY = "jxbidding:vehicle-search-history";
const MAX_HISTORY = 8;

const formatMoney = (value: number | null) =>
  value == null
    ? null
    : `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

const parseOdometer = (raw: string | null): number | null => {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  const n = parseInt(digits, 10);
  return isNaN(n) ? null : n;
};

const KNOWN_MAKES = [
  "TOYOTA",
  "HONDA",
  "FORD",
  "CHEVROLET",
  "CHEVY",
  "BMW",
  "MERCEDES",
  "AUDI",
  "NISSAN",
  "HYUNDAI",
  "KIA",
  "SUBARU",
  "VOLKSWAGEN",
  "JEEP",
  "RAM",
  "DODGE",
  "LEXUS",
  "ACURA",
  "MAZDA",
  "MITSUBISHI",
  "INFINITI",
  "CADILLAC",
  "BUICK",
  "GMC",
  "LINCOLN",
  "VOLVO",
  "PORSCHE",
  "TESLA",
  "LAND ROVER",
  "JAGUAR",
  "CHRYSLER",
  "FIAT",
  "MINI",
];

const extractMake = (title: string | null): string | null => {
  if (!title) return null;
  const upper = title.toUpperCase();
  return KNOWN_MAKES.find((make) => upper.includes(make)) ?? null;
};

const sortOptions: { value: SortKey; label: string }[] = [
  { value: "default", label: "Default order" },
  { value: "erv_desc", label: "Retail value: High → Low" },
  { value: "erv_asc", label: "Retail value: Low → High" },
  { value: "bid_desc", label: "Current bid: High → Low" },
  { value: "bid_asc", label: "Current bid: Low → High" },
  { value: "lot_asc", label: "Lot number" },
];

function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(history: string[]) {
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history));
  } catch {
    // ignore
  }
}

export default function VehicleSearchPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  // ── query state ──
  const [draftQuery, setDraftQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // ── filter state ──
  const [locationFilter, setLocationFilter] = useState("all");
  const [damageFilter, setDamageFilter] = useState("all");
  const [titleFilter, setTitleFilter] = useState("all");
  const [makeFilter, setMakeFilter] = useState("all");
  const [minErv, setMinErv] = useState("");
  const [maxErv, setMaxErv] = useState("");
  const [maxOdo, setMaxOdo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  // ── sort / view ──
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // ── watchlist ──
  const [savedLotKeys, setSavedLotKeys] = useState<string[]>([]);
  const [savingLotKey, setSavingLotKey] = useState<string | null>(null);

  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const isAuthenticated = Boolean(user && token);
  const canManageWatchlist =
    user?.role === "admin" ||
    user?.role === "dealer" ||
    user?.role === "broker";

  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  const searchUrl = useMemo(() => {
    const query = activeQuery.trim();
    if (query.length < 2) return null;
    const endpoint = isAuthenticated
      ? "/ai/authenticated-copart-search"
      : "/public/vehicles/copart-search";
    return `${endpoint}?query=${encodeURIComponent(query)}&limit=48`;
  }, [activeQuery, isAuthenticated]);

  const { data, loading, error } =
    useGet<CopartPublicSearchResponse>(searchUrl);
  const { data: watchlistData } = useGet<LotWatchlistItem[]>(
    canManageWatchlist ? "/vehicles/watchlist" : null,
  );

  useEffect(() => {
    if (watchlistData)
      setSavedLotKeys(
        watchlistData.map((item) => `${item.platform}:${item.lotNumber}`),
      );
  }, [watchlistData]);

  // derived filter option lists
  const locationOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.results ?? [])
            .map((r) => r.location?.trim())
            .filter((v): v is string => Boolean(v)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.results],
  );
  const damageOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.results ?? [])
            .map((r) => r.damage?.trim())
            .filter((v): v is string => Boolean(v)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.results],
  );
  const titleOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.results ?? [])
            .map((r) => r.titleType?.trim())
            .filter((v): v is string => Boolean(v)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.results],
  );
  const makeOptions = useMemo(
    () =>
      Array.from(
        new Set(
          (data?.results ?? [])
            .map((r) => extractMake(r.title))
            .filter((v): v is string => Boolean(v)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data?.results],
  );

  // filtered + sorted results
  const filteredResults = useMemo(() => {
    const minErvNum = minErv ? parseFloat(minErv) : null;
    const maxErvNum = maxErv ? parseFloat(maxErv) : null;
    const maxOdoNum = maxOdo ? parseFloat(maxOdo) * 1000 : null;

    const filtered = (data?.results ?? []).filter((r) => {
      if (locationFilter !== "all" && r.location?.trim() !== locationFilter)
        return false;
      if (damageFilter !== "all" && r.damage?.trim() !== damageFilter)
        return false;
      if (titleFilter !== "all" && r.titleType?.trim() !== titleFilter)
        return false;
      if (makeFilter !== "all" && extractMake(r.title) !== makeFilter)
        return false;
      if (minErvNum !== null && (r.estimatedRetailValue ?? 0) < minErvNum)
        return false;
      if (
        maxErvNum !== null &&
        (r.estimatedRetailValue ?? Infinity) > maxErvNum
      )
        return false;
      if (
        maxOdoNum !== null &&
        (parseOdometer(r.odometer) ?? Infinity) > maxOdoNum
      )
        return false;
      return true;
    });

    switch (sortKey) {
      case "erv_desc":
        return [...filtered].sort(
          (a, b) =>
            (b.estimatedRetailValue ?? 0) - (a.estimatedRetailValue ?? 0),
        );
      case "erv_asc":
        return [...filtered].sort(
          (a, b) =>
            (a.estimatedRetailValue ?? 0) - (b.estimatedRetailValue ?? 0),
        );
      case "bid_desc":
        return [...filtered].sort(
          (a, b) => (b.currentBid ?? 0) - (a.currentBid ?? 0),
        );
      case "bid_asc":
        return [...filtered].sort(
          (a, b) => (a.currentBid ?? 0) - (b.currentBid ?? 0),
        );
      case "lot_asc":
        return [...filtered].sort((a, b) =>
          a.lotNumber.localeCompare(b.lotNumber),
        );
      default:
        return filtered;
    }
  }, [
    damageFilter,
    data?.results,
    locationFilter,
    makeFilter,
    maxErv,
    maxOdo,
    minErv,
    sortKey,
    titleFilter,
  ]);

  // result price stats
  const stats = useMemo(() => {
    const values = filteredResults
      .map((r) => r.estimatedRetailValue)
      .filter((v): v is number => v !== null);
    if (!values.length) return null;
    return { min: Math.min(...values), max: Math.max(...values) };
  }, [filteredResults]);

  // active filter chips
  const activeFilters = useMemo(() => {
    const chips: { key: string; label: string; clear: () => void }[] = [];
    if (locationFilter !== "all")
      chips.push({
        key: "location",
        label: `Location: ${locationFilter}`,
        clear: () => setLocationFilter("all"),
      });
    if (damageFilter !== "all")
      chips.push({
        key: "damage",
        label: `Damage: ${damageFilter}`,
        clear: () => setDamageFilter("all"),
      });
    if (titleFilter !== "all")
      chips.push({
        key: "title",
        label: `Title: ${titleFilter}`,
        clear: () => setTitleFilter("all"),
      });
    if (makeFilter !== "all")
      chips.push({
        key: "make",
        label: `Make: ${makeFilter}`,
        clear: () => setMakeFilter("all"),
      });
    if (minErv)
      chips.push({
        key: "minErv",
        label: `Min value: $${minErv}`,
        clear: () => setMinErv(""),
      });
    if (maxErv)
      chips.push({
        key: "maxErv",
        label: `Max value: $${maxErv}`,
        clear: () => setMaxErv(""),
      });
    if (maxOdo)
      chips.push({
        key: "maxOdo",
        label: `Max odometer: ${maxOdo}k mi`,
        clear: () => setMaxOdo(""),
      });
    return chips;
  }, [
    damageFilter,
    locationFilter,
    makeFilter,
    maxErv,
    maxOdo,
    minErv,
    titleFilter,
  ]);

  const clearAllFilters = useCallback(() => {
    setLocationFilter("all");
    setDamageFilter("all");
    setTitleFilter("all");
    setMakeFilter("all");
    setMinErv("");
    setMaxErv("");
    setMaxOdo("");
  }, []);

  // detect 8-digit lot number
  const isLotNumber = /^\d{8}$/.test(draftQuery.trim());

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextQuery = draftQuery.trim();
    if (nextQuery.length < 2) return;
    clearAllFilters();
    setSortKey("default");
    setActiveQuery(nextQuery);
    setShowHistory(false);
    const next = [nextQuery, ...history.filter((h) => h !== nextQuery)].slice(
      0,
      MAX_HISTORY,
    );
    setHistory(next);
    saveHistory(next);
  };

  const applyHistory = (q: string) => {
    setDraftQuery(q);
    setActiveQuery(q);
    setShowHistory(false);
    clearAllFilters();
  };

  const removeHistory = (q: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = history.filter((h) => h !== q);
    setHistory(next);
    saveHistory(next);
  };

  const hasSearch = activeQuery.trim().length >= 2;

  const onSaveLot = async (result: CopartPublicSearchResult) => {
    if (!isAuthenticated) {
      showToast({
        title: "Sign in required",
        description:
          "Sign in as an admin, dealer, or broker to save lots to your watchlist.",
        variant: "info",
      });
      router.push("/login");
      return;
    }
    if (!canManageWatchlist) {
      showToast({
        title: "Watchlist unavailable",
        description:
          "Watchlists are available for admin, dealer, and broker accounts.",
        variant: "error",
      });
      return;
    }
    const lotKey = `copart:${result.lotNumber}`;
    if (savedLotKeys.includes(lotKey)) return;
    setSavingLotKey(lotKey);
    try {
      await post<LotWatchlistItem, SaveLotWatchlistPayload>(
        "/vehicles/watchlist",
        {
          lotNumber: result.lotNumber,
          platform: "copart",
          sourceUrl: result.sourceUrl,
          location: result.location,
          titleCode: result.titleType,
          damage: result.damage,
          odometer: result.odometer,
          estimatedValue: result.estimatedRetailValue,
          imageUrl: result.imageUrl,
          imageUrls: result.imageUrl ? [result.imageUrl] : [],
          saleTitle: result.title,
        },
      );
      setSavedLotKeys((prev) =>
        prev.includes(lotKey) ? prev : [...prev, lotKey],
      );
      showToast({
        title: "Saved to watchlist",
        description: `Lot ${result.lotNumber} added to watchlist.`,
        variant: "success",
      });
    } catch (saveError) {
      showToast({
        title: "Save failed",
        description:
          saveError instanceof Error
            ? saveError.message
            : "Unable to save this lot.",
        variant: "error",
      });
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
            ? "Search global Copart inventory. Filter by location, damage, title, make, price range, and odometer."
            : "Search global Copart inventory by make, model, lot number, VIN, or damage keywords."
        }
      />

      {/* ── Search bar ── */}
      <Card className="p-4 sm:p-6">
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-textSecondary"
              />
              <form id="search-form" role="search" onSubmit={onSubmit}>
                <label htmlFor="vehicle-search-query" className="sr-only">
                  Search Copart inventory by make, model, lot number, or VIN
                </label>
                <input
                  id="vehicle-search-query"
                  name="query"
                  type="search"
                  ref={inputRef}
                  aria-label="Search Copart inventory by make, model, lot number, or VIN"
                  className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-4 text-sm text-textPrimary placeholder:text-textSecondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  placeholder="Toyota Camry, 74029845, front end damage, clean title…"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  onFocus={() => setShowHistory(true)}
                  onBlur={() => setTimeout(() => setShowHistory(false), 150)}
                  autoComplete="off"
                />
              </form>

              {/* history dropdown */}
              {showHistory && history.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-10 mt-1 rounded-md border border-border bg-card shadow-lg">
                  <p className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-textSecondary">
                    <Clock size={12} aria-hidden="true" /> Recent searches
                  </p>
                  {history.map((q) => (
                    <div
                      key={q}
                      className="flex w-full items-center justify-between hover:bg-gold/10"
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
                        onMouseDown={() => applyHistory(q)}
                      >
                        <Search
                          size={13}
                          aria-hidden="true"
                          className="shrink-0 text-textSecondary"
                        />
                        <span className="truncate">{q}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${q} from recent searches`}
                        className="px-3 py-2 text-textSecondary hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold"
                        onMouseDown={(e) => removeHistory(q, e)}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <Button
              form="search-form"
              type="submit"
              className="gap-2 sm:min-w-36"
              disabled={draftQuery.trim().length < 2 || loading}
            >
              <Search size={16} aria-hidden="true" />
              {loading ? "Searching…" : "Search"}
            </Button>
          </div>

          {/* lot-number quick jump */}
          {isLotNumber && (
            <div className="flex items-center gap-2 rounded-md border border-gold/40 bg-amber-50/70 px-3 py-2 text-sm">
              <ExternalLink
                size={14}
                aria-hidden="true"
                className="text-goldText"
              />
              <span className="text-textSecondary">
                Looks like a lot number.
              </span>
              <Link
                href={`/vehicle-search/${draftQuery.trim()}`}
                className="font-semibold text-goldText underline-offset-4 hover:underline"
              >
                Go directly to Lot {draftQuery.trim()} →
              </Link>
            </div>
          )}
        </div>
      </Card>

      {loading && hasSearch ? <PageSkeleton cards={3} rows={4} /> : null}
      {error && hasSearch && !loading ? (
        <ApiFallback
          title="Unable to search Copart inventory"
          message={error}
        />
      ) : null}

      {!hasSearch ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <Search size={36} className="text-textSecondary/40" />
          <p className="text-sm text-textSecondary">
            Enter a make, model, lot number, or keyword to search Copart
            inventory.
          </p>
          {history.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {history.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => applyHistory(q)}
                  className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-textSecondary hover:border-gold/40 hover:text-textPrimary"
                >
                  <Clock size={11} />
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {hasSearch && !loading && !error ? (
        <div className="space-y-4">
          {/* ── toolbar ── */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-textPrimary">
                {filteredResults.length}{" "}
                {filteredResults.length === 1 ? "lot" : "lots"}
                {filteredResults.length !== (data?.results.length ?? 0)
                  ? ` (filtered from ${data?.results.length ?? 0})`
                  : ""}
              </p>
              {stats && (
                <p className="text-xs text-textSecondary">
                  Retail value range: {formatMoney(stats.min)} –{" "}
                  {formatMoney(stats.max)}
                </p>
              )}
              {data?.searchResultsLabel && (
                <p className="text-xs text-textSecondary">
                  {data.searchResultsLabel}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* filter toggle */}
              <button
                type="button"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((v) => !v)}
                className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                  showFilters
                    ? "border-gold/60 bg-amber-50 text-goldText"
                    : "border-border text-textSecondary hover:border-gold/40 hover:text-textPrimary"
                }`}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />
                Filters
                {activeFilters.length > 0 && (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-textPrimary">
                    {activeFilters.length}
                  </span>
                )}
                {showFilters ? (
                  <ChevronUp size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
              </button>

              {/* grid / list toggle */}
              <div
                role="group"
                aria-label="Results view mode"
                className="flex items-center gap-1 rounded-md border border-border p-0.5"
              >
                <button
                  type="button"
                  title="Grid view"
                  aria-label="Grid view"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                  className={`rounded p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${viewMode === "grid" ? "bg-amber-50 text-goldText" : "text-textSecondary hover:text-textPrimary"}`}
                >
                  <Grid3X3 size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="List view"
                  aria-label="List view"
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                  className={`rounded p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${viewMode === "list" ? "bg-amber-50 text-goldText" : "text-textSecondary hover:text-textPrimary"}`}
                >
                  <LayoutList size={15} aria-hidden="true" />
                </button>
              </div>

              {/* sort */}
              <div className="flex items-center gap-1.5">
                <ArrowDownUp
                  size={14}
                  aria-hidden="true"
                  className="text-textSecondary"
                />
                <select
                  aria-label="Sort vehicle search results"
                  name="sort"
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                  className="rounded-md border border-border bg-background px-2 py-1.5 text-sm text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  {sortOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* ── advanced filter panel ── */}
          {showFilters && (
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-textPrimary">
                  <Filter size={14} /> Advanced Filters
                </p>
                {activeFilters.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs text-textSecondary underline hover:text-textPrimary"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FilterSelect
                  label="Location"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                >
                  <option value="all">All locations</option>
                  {locationOptions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </FilterSelect>

                <FilterSelect
                  label="Damage type"
                  value={damageFilter}
                  onChange={(e) => setDamageFilter(e.target.value)}
                >
                  <option value="all">All damage types</option>
                  {damageOptions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </FilterSelect>

                <FilterSelect
                  label="Title type"
                  value={titleFilter}
                  onChange={(e) => setTitleFilter(e.target.value)}
                >
                  <option value="all">All titles</option>
                  {titleOptions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </FilterSelect>

                <FilterSelect
                  label="Make"
                  value={makeFilter}
                  onChange={(e) => setMakeFilter(e.target.value)}
                >
                  <option value="all">All makes</option>
                  {makeOptions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </FilterSelect>

                <div className="space-y-1">
                  <label
                    htmlFor="filter-min-erv"
                    className="text-xs font-semibold uppercase tracking-wider text-textSecondary"
                  >
                    Min retail value ($)
                  </label>
                  <input
                    id="filter-min-erv"
                    name="minErv"
                    type="number"
                    min={0}
                    placeholder="0"
                    value={minErv}
                    onChange={(e) => setMinErv(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="filter-max-erv"
                    className="text-xs font-semibold uppercase tracking-wider text-textSecondary"
                  >
                    Max retail value ($)
                  </label>
                  <input
                    id="filter-max-erv"
                    name="maxErv"
                    type="number"
                    min={0}
                    placeholder="No limit"
                    value={maxErv}
                    onChange={(e) => setMaxErv(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="filter-max-odo"
                    className="text-xs font-semibold uppercase tracking-wider text-textSecondary"
                  >
                    Max odometer (k miles)
                  </label>
                  <input
                    id="filter-max-odo"
                    name="maxOdo"
                    type="number"
                    min={0}
                    placeholder="e.g. 100"
                    value={maxOdo}
                    onChange={(e) => setMaxOdo(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  />
                </div>
              </div>
            </Card>
          )}

          {/* ── active filter chips ── */}
          {activeFilters.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {activeFilters.map((chip) => (
                <span
                  key={chip.key}
                  className="flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-xs text-textPrimary"
                >
                  {chip.label}
                  <button
                    type="button"
                    aria-label={`Remove filter ${chip.label}`}
                    onClick={chip.clear}
                    className="text-textSecondary hover:text-textPrimary"
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="rounded-full border border-border px-2.5 py-1 text-xs text-textSecondary hover:text-textPrimary"
              >
                Clear all
              </button>
            </div>
          )}

          {/* ── empty states ── */}
          {data && data.results.length === 0 && (
            <p className="text-sm text-textSecondary">
              No cars matched your search. Try a broader make, a lot number, or
              a different keyword.
            </p>
          )}
          {data && data.results.length > 0 && filteredResults.length === 0 && (
            <div className="flex items-center gap-3 rounded-md border border-border bg-card px-4 py-3 text-sm text-textSecondary">
              <Filter size={15} />
              No lots match the active filters.{" "}
              <button
                type="button"
                onClick={clearAllFilters}
                className="underline hover:text-textPrimary"
              >
                Clear filters
              </button>
            </div>
          )}

          {/* ── grid view ── */}
          {filteredResults.length > 0 && viewMode === "grid" && (
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {filteredResults.map((result) => {
                const lotKey = `copart:${result.lotNumber}`;
                const isSaved = savedLotKeys.includes(lotKey);
                const isSaving = savingLotKey === lotKey;
                return (
                  <div
                    key={`${result.lotNumber}-${result.sourceUrl ?? result.title ?? "lot"}`}
                    className="flex flex-col rounded-xl border border-border bg-background transition-shadow hover:shadow-md"
                  >
                    {/* image */}
                    <div className="overflow-hidden rounded-t-xl border-b border-border bg-card">
                      {result.imageUrl ? (
                        <img
                          src={result.imageUrl}
                          alt={result.title ?? `Lot ${result.lotNumber}`}
                          width={640}
                          height={400}
                          loading="lazy"
                          className="aspect-[16/10] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[16/10] items-center justify-center text-sm text-textSecondary">
                          No photo
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col gap-3 p-4">
                      {/* badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="default">#{result.lotNumber}</Badge>
                        {result.titleType && (
                          <Badge tone="info">{result.titleType}</Badge>
                        )}
                        {result.currentBid != null && (
                          <Badge tone="warning">
                            Bid {formatMoney(result.currentBid)}
                          </Badge>
                        )}
                        {isSaved && <Badge tone="success">Saved</Badge>}
                      </div>

                      {/* title */}
                      <h3 className="text-sm font-semibold leading-snug text-textPrimary">
                        {result.title ?? `Copart Lot ${result.lotNumber}`}
                      </h3>

                      {/* location */}
                      <div className="flex items-center gap-1.5 text-xs text-textSecondary">
                        <MapPin size={12} />
                        {result.location ?? "Location TBD"}
                      </div>

                      {/* stats */}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-card p-3 text-xs">
                        <div>
                          <span className="text-textSecondary">
                            Retail value
                          </span>
                          <p className="mt-0.5 font-semibold text-textPrimary">
                            {formatMoney(result.estimatedRetailValue) ?? "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-textSecondary">
                            Current bid
                          </span>
                          <p className="mt-0.5 font-semibold text-textPrimary">
                            {formatMoney(result.currentBid) ?? "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-textSecondary">Damage</span>
                          <p className="mt-0.5 truncate font-semibold text-textPrimary">
                            {result.damage ?? "—"}
                          </p>
                        </div>
                        <div className="flex items-start gap-1">
                          <Gauge
                            size={11}
                            className="mt-1 shrink-0 text-textSecondary"
                          />
                          <div>
                            <span className="text-textSecondary">Odometer</span>
                            <p className="font-semibold text-textPrimary">
                              {result.odometer ?? "—"}
                            </p>
                          </div>
                        </div>
                      </div>

                      {result.saleInfo && (
                        <p className="text-xs text-textSecondary">
                          {result.saleInfo}
                        </p>
                      )}

                      {result.aiReview && (
                        <div className="flex items-center gap-1.5 text-xs text-textSecondary">
                          <Badge
                            tone={
                              result.aiReview.signals.some(
                                (signal) => signal.severity === "high",
                              )
                                ? "critical"
                                : result.aiReview.signals.some(
                                      (signal) => signal.severity === "warning",
                                    )
                                  ? "warning"
                                  : "success"
                            }
                          >
                            AI {result.aiReview.confidence}%
                          </Badge>
                          <span className="truncate">
                            {result.aiReview.signals[0]?.title ??
                              "No high-risk signal"}
                          </span>
                        </div>
                      )}

                      {/* actions */}
                      <div className="mt-auto flex flex-wrap gap-2 pt-1">
                        <Link
                          href={`/vehicle-search/${result.lotNumber}`}
                          className="flex-1"
                        >
                          <Button variant="outline" className="w-full">
                            View Details
                          </Button>
                        </Link>
                        <Button
                          variant="outline"
                          className="gap-1.5"
                          onClick={() => void onSaveLot(result)}
                          disabled={isSaved || isSaving}
                        >
                          <Heart
                            size={14}
                            className={isSaved ? "fill-gold text-gold" : ""}
                          />
                          {isSaved ? "Saved" : isSaving ? "…" : "Save"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── list view ── */}
          {filteredResults.length > 0 && viewMode === "list" && (
            <div className="space-y-2">
              {filteredResults.map((result) => {
                const lotKey = `copart:${result.lotNumber}`;
                const isSaved = savedLotKeys.includes(lotKey);
                const isSaving = savingLotKey === lotKey;
                return (
                  <div
                    key={`${result.lotNumber}-${result.sourceUrl ?? result.title ?? "lot"}`}
                    className="flex gap-4 rounded-xl border border-border bg-background p-4 transition-shadow hover:shadow-md"
                  >
                    {/* thumbnail */}
                    <div className="hidden h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-border bg-card sm:block">
                      {result.imageUrl ? (
                        <img
                          src={result.imageUrl}
                          alt={result.title ?? `Lot ${result.lotNumber}`}
                          width={112}
                          height={80}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-textSecondary">
                          No photo
                        </div>
                      )}
                    </div>

                    {/* info */}
                    <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="default">#{result.lotNumber}</Badge>
                          {result.titleType && (
                            <Badge tone="info">{result.titleType}</Badge>
                          )}
                          {result.currentBid != null && (
                            <Badge tone="warning">
                              Bid {formatMoney(result.currentBid)}
                            </Badge>
                          )}
                          {isSaved && <Badge tone="success">Saved</Badge>}
                        </div>
                        <p className="truncate text-sm font-semibold text-textPrimary">
                          {result.title ?? `Lot ${result.lotNumber}`}
                        </p>
                        <div className="flex items-center gap-1 text-xs text-textSecondary">
                          <MapPin size={11} />
                          {result.location ?? "TBD"}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-1 text-xs">
                        <div>
                          <span className="text-textSecondary">Retail</span>
                          <p className="font-semibold text-textPrimary">
                            {formatMoney(result.estimatedRetailValue) ?? "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-textSecondary">Damage</span>
                          <p className="font-semibold text-textPrimary">
                            {result.damage ?? "—"}
                          </p>
                        </div>
                        <div>
                          <span className="text-textSecondary">Odometer</span>
                          <p className="font-semibold text-textPrimary">
                            {result.odometer ?? "—"}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 gap-2">
                        <Link href={`/vehicle-search/${result.lotNumber}`}>
                          <Button variant="outline" className="text-xs">
                            View
                          </Button>
                        </Link>
                        <Button
                          variant="outline"
                          className="gap-1 text-xs"
                          onClick={() => void onSaveLot(result)}
                          disabled={isSaved || isSaving}
                        >
                          <Heart
                            size={13}
                            className={isSaved ? "fill-gold text-gold" : ""}
                          />
                          {isSaved ? "Saved" : isSaving ? "…" : "Save"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );

  if (isAuthenticated) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(circle_at_top,_rgba(217,180,67,0.16),_transparent_32%),linear-gradient(180deg,_#f8fafc_0%,_#eef2f7_100%)]">
      <header className="border-b border-border/80 bg-card/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            prefetch={false}
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background">
              <Gavel aria-hidden="true" className="h-4 w-4 text-textPrimary" />
            </div>
            <div className="flex flex-col">
              <span
                translate="no"
                className="font-grotesk text-lg font-bold leading-none tracking-tight text-textPrimary"
              >
                Bidnix
              </span>
              <span className="text-[11px] font-medium text-textSecondary">
                Public Auction Search
              </span>
            </div>
          </Link>

          <nav
            aria-label="Public navigation"
            className="flex items-center gap-2 sm:gap-3"
          >
            <Link
              href="/"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-textSecondary transition-colors hover:bg-background hover:text-textPrimary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-textPrimary"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Home</span>
            </Link>
            <Link
              href="/login"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg bg-textPrimary px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <LogIn aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
          {content}
        </div>
      </main>
    </div>
  );
}
