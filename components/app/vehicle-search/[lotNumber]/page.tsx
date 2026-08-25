'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calendar,
  ExternalLink,
  FileText,
  Gavel,
  Heart,
  ImageIcon,
  MapPin,
  ShieldCheck,
} from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FullscreenImageGallery } from '@/components/shared/fullscreen-image-gallery';
import { PageHeader } from '@/components/shared/page-header';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/ui/toast-provider';
import type { LotWatchlistItem } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

type ImportedCopartLot = { vehicleId: string; created: boolean; lotNumber: string };

type BrokerOption = {
  id: string;
  user: {
    name: string;
  };
};

type PaginatedResponse<T> = {
  data: T[];
  total: number;
};

type PublicCopartLotDetail = {
  lotNumber: string;
  platform: 'copart';
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  specifications?: Record<string, string>;
  source?: 'authenticated-copart-session';
  aiReview?: {
    confidence: number;
    disclaimer: string;
    signals: Array<{ severity: 'info' | 'warning' | 'high'; title: string; detail: string }>;
  };
  scrapeAudit?: {
    status: 'ready' | 'review-needed' | 'not-ready';
    issues: Array<{ severity: 'info' | 'warning' | 'high'; detail: string }>;
  };
};

type SaveLotWatchlistPayload = {
  lotNumber: string;
  platform: 'copart';
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export default function VehicleSearchLotPage({
  params,
}: {
  params: Promise<{ lotNumber: string }>;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { lotNumber } = use(params);
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const isAuthenticated = Boolean(user && token);
  const canManageWatchlist =
    user?.role === 'admin' || user?.role === 'dealer' || user?.role === 'broker';
  const isCustomer = user?.role === 'customer';
  const canPlacePreBid = canManageWatchlist || isCustomer;
  const [savedLotKeys, setSavedLotKeys] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [preBidAmount, setPreBidAmount] = useState('');
  const [selectedBrokerId, setSelectedBrokerId] = useState('');
  const [submittingPreBid, setSubmittingPreBid] = useState(false);
  const detailUrl = isAuthenticated
    ? `/ai/authenticated-copart-lot?lotNumber=${encodeURIComponent(lotNumber)}`
    : `/public/vehicles/copart-lot?lotNumber=${encodeURIComponent(lotNumber)}`;
  const { data, loading, error } = useGet<PublicCopartLotDetail>(detailUrl);
  const { data: watchlistData } = useGet<LotWatchlistItem[]>(
    canManageWatchlist ? '/vehicles/watchlist' : null,
  );
  const { data: brokersData } = useGet<PaginatedResponse<BrokerOption>>(
    isCustomer ? '/brokers?limit=100&offset=0' : null,
  );
  const brokerOptions = brokersData?.data ?? [];

  useEffect(() => {
    if (watchlistData) {
      setSavedLotKeys(watchlistData.map((item) => `${item.platform}:${item.lotNumber}`));
    }
  }, [watchlistData]);

  useEffect(() => {
    if (isCustomer && brokerOptions.length === 1) {
      setSelectedBrokerId(brokerOptions[0].id);
    }
  }, [brokerOptions, isCustomer]);

  const content = (() => {
    if (loading && !data) {
      return <PageSkeleton cards={4} rows={6} />;
    }

    if (error) {
      return <ApiFallback title="Unable to load lot details" message={error} />;
    }

    if (!data) {
      return null;
    }

    const lotKey = `copart:${data.lotNumber}`;
    const isSaved = savedLotKeys.includes(lotKey);
    const vehicleName =
      [data.year, data.make, data.model].filter(Boolean).join(' ') || `Lot ${data.lotNumber}`;
    const breadcrumbs: BreadcrumbItem[] = [
      { label: 'Vehicle Search', href: '/vehicle-search' },
      { label: `Lot ${data.lotNumber}` },
    ];
    const galleryImages = Array.from(
      new Set(
        [data.imageUrl, ...data.imageUrls].filter((value): value is string => Boolean(value)),
      ),
    );
    const primaryImage = galleryImages[0] ?? null;

    const onSaveLot = async () => {
      if (!isAuthenticated) {
        showToast({
          title: 'Sign in required',
          description: 'Sign in as an admin, dealer, or broker to save this lot to your watchlist.',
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

      if (isSaved) {
        return;
      }

      setSaving(true);

      try {
        await post<LotWatchlistItem, SaveLotWatchlistPayload>('/vehicles/watchlist', {
          lotNumber: data.lotNumber,
          platform: 'copart',
          sourceUrl: data.sourceUrl,
          year: data.year,
          make: data.make,
          model: data.model,
          vin: data.vin,
          location: data.location,
          titleCode: data.titleCode,
          damage: data.damage,
          odometer: data.odometer,
          estimatedValue: data.estimatedValue,
          auctionDate: data.auctionDate,
          description: data.description,
          imageUrl: primaryImage,
          imageUrls: galleryImages,
          sellerName: data.sellerName,
          saleTitle: data.saleTitle,
          sellerHighlights: data.sellerHighlights,
        });
        setSavedLotKeys((current) => (current.includes(lotKey) ? current : [...current, lotKey]));
        showToast({
          title: 'Saved to watchlist',
          description: `Lot ${data.lotNumber} was added to your watchlist.`,
          variant: 'success',
        });
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : 'Unable to save this lot.';
        showToast({ title: 'Save failed', description: message, variant: 'error' });
      } finally {
        setSaving(false);
      }
    };

    const onSubmitPreBid = async () => {
      if (!isAuthenticated || !canPlacePreBid) {
        showToast({
          title: 'Pre-bid unavailable',
          description: 'Sign in to submit a pre-bid.',
          variant: 'info',
        });
        return;
      }

      if (isCustomer && !selectedBrokerId) {
        showToast({
          title: 'Choose a broker',
          description: 'Select the broker who should review and submit this request.',
          variant: 'error',
        });
        return;
      }

      const amount = Number(preBidAmount.replace(/[^0-9.]/g, ''));
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast({
          title: 'Enter a valid amount',
          description: 'Use a positive bid ceiling before submitting.',
          variant: 'error',
        });
        return;
      }

      setSubmittingPreBid(true);
      try {
        const imported = await post<ImportedCopartLot, { lotInput: string; brokerId?: string }>(
          '/vehicles/import/copart-lot',
          { lotInput: data.lotNumber, ...(isCustomer ? { brokerId: selectedBrokerId } : {}) },
        );
        await post('/bids', {
          vehicleId: imported.vehicleId,
          amount,
          source: 'desk',
          ...(isCustomer ? { brokerId: selectedBrokerId } : {}),
        });
        showToast({
          title: isCustomer ? 'Pre-bid request submitted' : 'Pre-bid submitted',
          description: isCustomer
            ? `Your $${amount.toLocaleString('en-US')} pre-bid request for lot ${data.lotNumber} is awaiting broker review.`
            : `Lot ${data.lotNumber} is now tracked with a $${amount.toLocaleString('en-US')} pre-bid ceiling.`,
          variant: 'success',
        });
        router.push('/bids');
      } catch (preBidError) {
        showToast({
          title: 'Pre-bid failed',
          description:
            preBidError instanceof Error
              ? preBidError.message
              : 'Unable to submit this pre-bid.',
          variant: 'error',
        });
      } finally {
        setSubmittingPreBid(false);
      }
    };

    return (
      <section className="space-y-6">
        <div className="space-y-3">
          <PageHeader
            title={vehicleName}
            description={
              data.source === 'authenticated-copart-session'
                ? `Authenticated Copart lot detail for lot #${data.lotNumber}, loaded through your authorized auction account.`
                : `Public Copart lot detail for lot #${data.lotNumber}. This page opens the listing inside JX Bidding without sending you to Copart.`
            }
            breadcrumbs={breadcrumbs}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="gap-2"
              onClick={() => void onSaveLot()}
              disabled={isSaved || saving}
            >
              <Heart size={16} />
              {isSaved ? 'Saved' : saving ? 'Saving...' : 'Save'}
            </Button>
            {canManageWatchlist ? (
              <Link href="/watchlist">
                <Button variant="outline">Watchlist</Button>
              </Link>
            ) : null}
          </div>
        </div>

        {canPlacePreBid ? (
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-textPrimary">Pre-bid</h2>
              <p className="mt-1 text-sm text-textSecondary">
                Track this lot in your workspace and submit a maximum bid before the live sale.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              {isCustomer ? (
                <select
                  aria-label="Broker reviewing this pre-bid"
                  value={selectedBrokerId}
                  onChange={(event) => setSelectedBrokerId(event.target.value)}
                  className="h-10 rounded-md border border-border bg-background px-3 text-sm text-textPrimary sm:w-52"
                >
                  <option value="">
                    {brokerOptions.length === 0 ? 'No brokers available' : 'Select broker'}
                  </option>
                  {brokerOptions.map((broker) => (
                    <option key={broker.id} value={broker.id}>
                      {broker.user.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <Input
                inputMode="decimal"
                placeholder="Maximum amount"
                value={preBidAmount}
                onChange={(event) => setPreBidAmount(event.target.value)}
                className="sm:w-44"
              />
              <Button
                className="gap-2"
                onClick={() => void onSubmitPreBid()}
                disabled={submittingPreBid || (isCustomer && !selectedBrokerId)}
              >
                <Gavel size={16} />
                {submittingPreBid
                  ? 'Submitting...'
                  : isCustomer
                    ? 'Request Pre-bid'
                    : 'Submit Pre-bid'}
              </Button>
            </div>
          </Card>
        ) : null}

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Platform
            </p>
            <p className="text-2xl font-semibold text-textPrimary">COPART</p>
            <p className="text-sm text-textSecondary">
              {data.source === 'authenticated-copart-session'
                ? 'Authenticated inventory session.'
                : 'Public inventory listing opened inside JX Bidding.'}
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Lot Number
            </p>
            <p className="text-2xl font-semibold text-textPrimary">{data.lotNumber}</p>
            <p className="text-sm text-textSecondary">Canonical Copart lot identifier.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Est. Value
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {data.estimatedValue != null ? usd.format(data.estimatedValue) : '—'}
            </p>
            <p className="text-sm text-textSecondary">
              Current estimated retail value from the public listing.
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Sale Date
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {data.auctionDate
                ? new Date(data.auctionDate).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : '—'}
            </p>
            <p className="text-sm text-textSecondary">
              Auction timing extracted from the public Copart page.
            </p>
          </Card>
        </div>

        {data.aiReview ? (
          <Card className="space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-textPrimary">AI Lot Advisory</h2>
                <p className="text-sm text-textSecondary">{data.aiReview.disclaimer}</p>
              </div>
              <Badge tone="info">{data.aiReview.confidence}% data confidence</Badge>
            </div>
            {data.aiReview.signals.slice(0, 4).map((signal) => (
              <div key={`${signal.title}-${signal.detail}`} className="border-t border-border pt-3">
                <Badge
                  tone={
                    signal.severity === 'high'
                      ? 'critical'
                      : signal.severity === 'warning'
                        ? 'warning'
                        : 'default'
                  }
                >
                  {signal.title}
                </Badge>
                <p className="mt-1 text-sm text-textSecondary">{signal.detail}</p>
              </div>
            ))}
            {data.scrapeAudit ? (
              <p className="border-t border-border pt-3 text-sm text-textSecondary">
                Scrape audit: {data.scrapeAudit.status.replace(/-/g, ' ')}
                {data.scrapeAudit.issues[0] ? ` - ${data.scrapeAudit.issues[0].detail}` : ''}
              </p>
            ) : null}
          </Card>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <Card className="overflow-hidden p-0">
            {primaryImage ? (
              <FullscreenImageGallery
                images={galleryImages}
                title={data.saleTitle ?? vehicleName}
                vehicleName={vehicleName}
              />
            ) : (
              <div className="flex min-h-72 flex-col items-center justify-center gap-3 bg-background p-6 text-center text-textSecondary sm:min-h-96">
                <ImageIcon size={28} />
                <div>
                  <p className="text-sm font-medium text-textPrimary">No lot photos available</p>
                  <p className="text-sm text-textSecondary">
                    The public listing loaded, but Copart did not expose gallery images for this
                    lot.
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <div>
              <h2 className="text-base font-semibold text-textPrimary">Lot Snapshot</h2>
              <p className="text-sm text-textSecondary">
                Public listing metadata captured from Copart.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Location</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-textPrimary">
                  <MapPin size={14} />
                  {data.location ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Title</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-textPrimary">
                  <ShieldCheck size={14} />
                  {data.titleCode ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Damage</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{data.damage ?? '—'}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Odometer</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{data.odometer ?? '—'}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">VIN</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{data.vin ?? '—'}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Seller</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {data.sellerName ?? '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-sm text-textSecondary">Sale Title</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-medium text-textPrimary">
                  <Calendar size={14} />
                  {data.saleTitle ?? '—'}
                </p>
              </div>
            </div>

            {Object.keys(data.specifications ?? {}).length > 0 ? (
              <div className="border-t border-border pt-4">
                <p className="text-sm font-semibold text-textPrimary">Copart Specifications</p>
                <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
                  {Object.entries(data.specifications ?? {}).map(([label, value]) => (
                    <div key={label}>
                      <p className="text-sm text-textSecondary">{label}</p>
                      <p className="mt-1 text-sm font-medium text-textPrimary">{value}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {data.description ? (
              <div>
                <p className="text-sm text-textSecondary">Description</p>
                <p className="mt-1 inline-flex items-start gap-2 text-sm text-textPrimary">
                  <FileText size={14} className="mt-0.5 shrink-0" />
                  {data.description}
                </p>
              </div>
            ) : null}

            {data.sourceUrl ? (
              <a
                href={data.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-medium text-gold hover:underline"
              >
                <ExternalLink size={15} />
                Open original Copart listing
              </a>
            ) : null}
          </Card>
        </div>
      </section>
    );
  })();

  if (isAuthenticated) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(217,180,67,0.20),_transparent_32%),linear-gradient(180deg,_#f8fafc_0%,_#eef2f7_100%)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">{content}</div>
    </main>
  );
}
