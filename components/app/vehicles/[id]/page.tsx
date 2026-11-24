'use client';

import Link from 'next/link';
import { use, useEffect, useMemo, useState } from 'react';
import { notFound } from 'next/navigation';
import {
  Calendar,
  Car,
  DollarSign,
  ExternalLink,
  FileText,
  Gavel,
  Hash,
  ImageIcon,
  MapPin,
  Sparkles,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FullscreenImageGallery } from '@/components/shared/fullscreen-image-gallery';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { post } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import type { Vehicle, VehicleStatus } from '@/shared/types';
import type { BreadcrumbItem } from '@/components/shared/breadcrumbs';

const statusToneMap: Record<VehicleStatus, 'success' | 'danger' | 'warning' | 'muted'> = {
  watching: 'muted',
  bidding: 'warning',
  won: 'success',
  lost: 'danger',
};

const invoiceToneMap: Record<string, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
  draft: 'muted',
  issued: 'warning',
  partially_paid: 'highlight',
  paid: 'success',
  overdue: 'danger',
  cancelled: 'muted',
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

type AiLotReview = {
  generatedAt: string;
  mode: 'deterministic-advisory' | 'nvidia-chat-advisory';
  providerStatus: 'not-configured' | 'available' | 'fallback';
  disclaimer: string;
  confidence: number;
  suggestedBidCeiling: number | null;
  estimatedValue: number | null;
  acquisitionDelta: number | null;
  signals: Array<{
    severity: 'info' | 'warning' | 'high';
    title: string;
    detail: string;
    sourceFields: string[];
  }>;
  sourceFields: string[];
  narrative?: {
    summary: string;
    cautions: string[];
    nextSteps: string[];
  };
};

type AiScrapeAudit = {
  generatedAt: string;
  mode: 'deterministic-scrape-audit';
  score: number;
  status: 'healthy' | 'needs-review' | 'unreliable';
  recommendedAction: 'none' | 'verify-fields' | 'refresh-lot' | 'manual-review';
  missingFields: string[];
  issues: Array<{
    severity: 'info' | 'warning' | 'high';
    code: string;
    detail: string;
    sourceFields: string[];
  }>;
  disclaimer: string;
};

type AiPreBidChecklist = {
  generatedAt: string;
  mode: 'deterministic-pre-bid-checklist';
  status: 'ready' | 'review-needed' | 'not-ready';
  summary: string;
  checks: Array<{
    status: 'complete' | 'review' | 'required';
    title: string;
    detail: string;
    sourceFields: string[];
  }>;
  disclaimer: string;
};

const reviewTone = {
  info: 'border-brandBlueLight bg-brandBlueLight/10 text-brandBlue',
  warning: 'border-warning/30 bg-warningLight text-warningDark',
  high: 'border-danger/30 bg-dangerLight text-dangerDark',
} as const;

const scrapeStatusTone = {
  healthy: 'border-success/30 bg-successLight text-successDark',
  'needs-review': 'border-warning/30 bg-warningLight text-warningDark',
  unreliable: 'border-danger/30 bg-dangerLight text-dangerDark',
} as const;

const checklistTone = {
  complete: 'border-success/30 bg-successLight text-successDark',
  review: 'border-warning/30 bg-warningLight text-warningDark',
  required: 'border-danger/30 bg-dangerLight text-dangerDark',
} as const;

export default function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { showToast } = useToast();
  const userRole = useAuthStore((state) => state.user?.role);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [fallbackGalleryImages, setFallbackGalleryImages] = useState<string[]>([]);
  const [preBidAmount, setPreBidAmount] = useState('');
  const [submittingPreBid, setSubmittingPreBid] = useState(false);
  const { data, loading, error, errorInfo } = useGet<Vehicle>(`/vehicles/${id}`);
  const { data: aiLotReview } = useGet<AiLotReview>(`/ai/lot-reviews/${id}`);
  const { data: aiScrapeAudit } = useGet<AiScrapeAudit>(`/ai/scrape-audits/${id}`);
  const { data: aiPreBidChecklist } = useGet<AiPreBidChecklist>(`/ai/pre-bid-checklists/${id}`);

  const formatDate = useMemo(
    () => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    [],
  );

  useEffect(() => {
    if (data) setVehicle(data);
  }, [data]);

  const persistedGalleryImages = useMemo(
    () =>
      Array.from(
        new Set(
          [vehicle?.imageUrl, ...(vehicle?.imageUrls ?? [])].filter((value): value is string =>
            Boolean(value),
          ),
        ),
      ),
    [vehicle?.imageUrl, vehicle?.imageUrls],
  );

  const galleryImages = useMemo(
    () =>
      Array.from(
        new Set([
          ...persistedGalleryImages,
          ...(persistedGalleryImages.length > 1 ? [] : fallbackGalleryImages),
        ]),
      ),
    [fallbackGalleryImages, persistedGalleryImages],
  );

  useEffect(() => {
    if (!vehicle?.sourceUrl || vehicle.platform !== 'copart' || persistedGalleryImages.length > 1) {
      setFallbackGalleryImages([]);
      return;
    }

    const controller = new AbortController();

    fetch(`/api/vehicles/${id}/gallery`, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'include',
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Gallery fallback failed with status ${response.status}`);
        }

        const payload = (await response.json()) as { images?: string[] };
        setFallbackGalleryImages(Array.isArray(payload.images) ? payload.images : []);
      })
      .catch((fetchError) => {
        if ((fetchError as Error).name !== 'AbortError') {
          setFallbackGalleryImages([]);
        }
      });

    return () => controller.abort();
  }, [persistedGalleryImages.length, vehicle?.platform, vehicle?.sourceUrl]);

  if (!loading && errorInfo?.status === 404) notFound();
  if (loading && !data)
    return (
      <AppShell>
        <PageSkeleton cards={4} rows={6} />
      </AppShell>
    );
  if (error) {
    showToast({
      title: 'Unable to load purchased inventory record',
      description: error,
      variant: 'error',
    });
    return (
      <AppShell>
        <ApiFallback title="Unable to load purchased inventory record" message={error} />
      </AppShell>
    );
  }
  if (!vehicle) return null;

  const vehicleName =
    [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') ||
    `Lot ${vehicle.lotNumber}`;
  const bids = vehicle.bids ?? [];
  const inventoryStatusLabel = vehicle.status === 'won' ? 'purchased' : vehicle.status;
  const invoiceSummary = vehicle.purchase?.invoice ?? null;
  const purchaseRecordedDate = vehicle.purchase?.createdAt
    ? formatDate.format(new Date(vehicle.purchase.createdAt))
    : vehicle.auctionDate
      ? formatDate.format(new Date(vehicle.auctionDate))
      : formatDate.format(new Date(vehicle.createdAt));
  const auctionSourceLabel = vehicle.platform === 'copart' ? 'Copart lot page' : 'Auction lot page';
  const sellerHighlights = vehicle.sellerHighlights ?? [];
  const breadcrumbs: BreadcrumbItem[] = [
    { label: 'Vehicles', href: '/vehicles' },
    { label: vehicleName },
  ];
  const canPlacePreBid =
    ['admin', 'dealer', 'broker', 'customer'].includes(userRole ?? '') &&
    ['watching', 'bidding'].includes(vehicle.status) &&
    Boolean(vehicle.brokerId && vehicle.customerId);

  const submitPreBid = async () => {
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
      await post('/bids', {
        vehicleId: vehicle.id,
        brokerId: vehicle.brokerId,
        customerId: vehicle.customerId,
        amount,
        source: 'desk',
      });
      setPreBidAmount('');
      showToast({
        title: userRole === 'customer' ? 'Pre-bid request submitted' : 'Pre-bid submitted',
        description:
          userRole === 'customer'
            ? `Your request for lot ${vehicle.lotNumber} is awaiting broker review.`
            : `Lot ${vehicle.lotNumber} now has a $${amount.toLocaleString('en-US')} pre-bid ceiling.`,
        variant: 'success',
      });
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
          title={vehicleName}
          description={`Purchased inventory record for lot #${vehicle.lotNumber} on ${vehicle.platform.toUpperCase()}. Auction activity remains visible for reference, but this page is framed as an acquired vehicle record.`}
          breadcrumbs={breadcrumbs}
          actions={
            <StatusBadge
              label={inventoryStatusLabel}
              tone={vehicle.status === 'won' ? 'success' : statusToneMap[vehicle.status]}
            />
          }
        />

        <div className="grid gap-4 md:grid-cols-4">
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Inventory Status
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {inventoryStatusLabel === 'purchased' ? 'Purchased' : inventoryStatusLabel}
            </p>
            <p className="text-sm text-textSecondary">
              This record stays in the purchased inventory view, not the live bidding queue.
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Platform
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {vehicle.platform.toUpperCase()}
            </p>
            <p className="text-sm text-textSecondary">Auction source for the acquired vehicle.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Est. Value
            </p>
            <p className="text-2xl font-semibold text-textPrimary">
              {vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}
            </p>
            <p className="text-sm text-textSecondary">
              Current estimated market value attached to this inventory record.
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-textSecondary">
              Recorded
            </p>
            <p className="text-2xl font-semibold text-textPrimary">{purchaseRecordedDate}</p>
            <p className="text-sm text-textSecondary">
              Using auction date when available, otherwise the internal record creation date.
            </p>
          </Card>
        </div>

        {aiPreBidChecklist ? (
          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={17} className="text-textSecondary" />
                  <h2 className="text-base font-semibold text-textPrimary">AI Pre-Bid Readiness</h2>
                </div>
                <p className="mt-2 text-sm text-textSecondary">{aiPreBidChecklist.summary}</p>
              </div>
              <span
                className={`w-fit rounded-full border px-2 py-0.5 text-xs font-semibold ${
                  aiPreBidChecklist.status === 'ready'
                    ? checklistTone.complete
                    : aiPreBidChecklist.status === 'review-needed'
                      ? checklistTone.review
                      : checklistTone.required
                }`}
              >
                {aiPreBidChecklist.status.replace('-', ' ')}
              </span>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {aiPreBidChecklist.checks.map((check) => (
                <div
                  key={check.title}
                  className={`rounded-lg border p-3 ${checklistTone[check.status]}`}
                >
                  <p className="text-sm font-semibold">{check.title}</p>
                  <p className="mt-1 text-sm opacity-90">{check.detail}</p>
                  <p className="mt-2 text-xs opacity-75">Verify: {check.sourceFields.join(', ')}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-textSecondary">{aiPreBidChecklist.disclaimer}</p>
          </Card>
        ) : null}

        {canPlacePreBid ? (
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
            <div>
              <h2 className="text-base font-semibold text-textPrimary">Pre-bid</h2>
              <p className="mt-1 text-sm text-textSecondary">
                Set the maximum amount for this tracked lot before its live sale.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Input
                inputMode="decimal"
                placeholder="Maximum amount"
                value={preBidAmount}
                onChange={(event) => setPreBidAmount(event.target.value)}
                className="sm:w-44"
              />
              <Button
                className="gap-2"
                onClick={() => void submitPreBid()}
                disabled={submittingPreBid}
              >
                <Gavel size={16} />
                {submittingPreBid
                  ? 'Submitting...'
                  : userRole === 'customer'
                    ? 'Request Pre-bid'
                    : 'Submit Pre-bid'}
              </Button>
            </div>
          </Card>
        ) : null}

        {aiLotReview ? (
          <Card className="border-brandBlueLight/40 bg-brandBlueLight/5 p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-brandBlue" />
                  <h2 className="text-base font-semibold text-textPrimary">AI Lot Review</h2>
                  <span className="border-brandBlueLight text-brandBlue rounded-full border bg-card px-2 py-0.5 text-xs font-semibold">
                    {aiLotReview.confidence}% data confidence
                  </span>
                  {aiLotReview.providerStatus === 'available' ? (
                    <span className="border-success/30 bg-successLight text-successDark rounded-full border px-2 py-0.5 text-xs font-semibold">
                      NVIDIA research added
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 max-w-3xl text-sm text-textSecondary">
                  {aiLotReview.disclaimer}
                </p>
              </div>
              <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="text-xs text-textSecondary">Suggested ceiling</p>
                  <p className="mt-1 text-sm font-semibold text-textPrimary">
                    {aiLotReview.suggestedBidCeiling == null
                      ? 'Unavailable'
                      : usd.format(aiLotReview.suggestedBidCeiling)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="text-xs text-textSecondary">Estimated value</p>
                  <p className="mt-1 text-sm font-semibold text-textPrimary">
                    {aiLotReview.estimatedValue == null
                      ? 'Unavailable'
                      : usd.format(aiLotReview.estimatedValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-card px-3 py-2">
                  <p className="text-xs text-textSecondary">Purchase margin</p>
                  <p className="mt-1 text-sm font-semibold text-textPrimary">
                    {aiLotReview.acquisitionDelta == null
                      ? 'Unavailable'
                      : usd.format(aiLotReview.acquisitionDelta)}
                  </p>
                </div>
              </div>
            </div>

            {aiLotReview.narrative ? (
              <div className="border-brandBlueLight/30 mt-4 grid gap-3 border-t pt-4 lg:grid-cols-3">
                <div className="lg:col-span-1">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-textSecondary">
                    Research summary
                  </p>
                  <p className="mt-2 text-sm text-textPrimary">{aiLotReview.narrative.summary}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-textSecondary">
                    Cautions
                  </p>
                  {aiLotReview.narrative.cautions.length ? (
                    <ul className="mt-2 space-y-1 text-sm text-textPrimary">
                      {aiLotReview.narrative.cautions.map((caution) => (
                        <li key={caution}>• {caution}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-textSecondary">
                      No additional cautions returned.
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-textSecondary">
                    Verify next
                  </p>
                  {aiLotReview.narrative.nextSteps.length ? (
                    <ul className="mt-2 space-y-1 text-sm text-textPrimary">
                      {aiLotReview.narrative.nextSteps.map((nextStep) => (
                        <li key={nextStep}>• {nextStep}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-textSecondary">
                      No additional verification steps returned.
                    </p>
                  )}
                </div>
              </div>
            ) : null}

            {aiLotReview.signals.length > 0 ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {aiLotReview.signals.map((signal) => (
                  <div
                    key={`${signal.severity}-${signal.title}`}
                    className={`rounded-lg border p-3 ${reviewTone[signal.severity]}`}
                  >
                    <div className="flex items-start gap-2">
                      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold">{signal.title}</p>
                        <p className="mt-1 text-sm opacity-90">{signal.detail}</p>
                        <p className="mt-2 text-xs opacity-75">
                          Based on: {signal.sourceFields.join(', ')}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-textSecondary">
                The stored lot data has no immediate risk flags. Confirm the auction source before
                acting.
              </p>
            )}
          </Card>
        ) : null}

        {aiScrapeAudit ? (
          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <FileText size={17} className="text-textSecondary" />
                  <h2 className="text-base font-semibold text-textPrimary">AI Scrape Audit</h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${scrapeStatusTone[aiScrapeAudit.status]}`}
                  >
                    {aiScrapeAudit.status.replace('-', ' ')}
                  </span>
                </div>
                <p className="mt-2 text-sm text-textSecondary">{aiScrapeAudit.disclaimer}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <p className="text-xs text-textSecondary">Quality score</p>
                  <p className="mt-1 text-sm font-semibold text-textPrimary">
                    {aiScrapeAudit.score}/100
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <p className="text-xs text-textSecondary">Recommended action</p>
                  <p className="mt-1 text-sm font-semibold capitalize text-textPrimary">
                    {aiScrapeAudit.recommendedAction.replace('-', ' ')}
                  </p>
                </div>
              </div>
            </div>

            {aiScrapeAudit.issues.length ? (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {aiScrapeAudit.issues.map((issue) => (
                  <div
                    key={issue.code}
                    className={`rounded-lg border p-3 ${reviewTone[issue.severity]}`}
                  >
                    <p className="text-sm font-semibold">{issue.code.replace(/_/g, ' ')}</p>
                    <p className="mt-1 text-sm opacity-90">{issue.detail}</p>
                    <p className="mt-2 text-xs opacity-75">
                      Affected: {issue.sourceFields.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-textSecondary">
                The stored scrape is complete and internally consistent.
              </p>
            )}
          </Card>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <Card className="overflow-hidden p-0">
            {galleryImages.length > 0 ? (
              <FullscreenImageGallery
                images={galleryImages}
                title={vehicle.saleTitle ?? vehicleName}
                vehicleName={vehicleName}
              />
            ) : (
              <div className="flex h-full min-h-72 flex-col items-center justify-center gap-3 bg-background p-6 text-center text-textSecondary sm:min-h-96">
                <ImageIcon size={28} />
                <div>
                  <p className="text-sm font-medium text-textPrimary">No lot photos saved yet</p>
                  <p className="text-sm text-textSecondary">
                    The inventory record exists, but this lot does not have an imported photo
                    gallery.
                  </p>
                </div>
              </div>
            )}
          </Card>

          <Card className="space-y-4 p-4 sm:p-5">
            <div>
              <h2 className="text-base font-semibold">Lot Snapshot</h2>
              <p className="text-sm text-textSecondary">
                Primary lot metadata captured from the auction source.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Lot Number</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">{vehicle.lotNumber}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Auction Account</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.auctionAccount?.platform?.toUpperCase() ??
                    vehicle.platform.toUpperCase()}{' '}
                  · {vehicle.auctionAccount?.id ?? vehicle.auctionAccountId ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Sale Title</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.saleTitle ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Seller</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.sellerName ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Record Created</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {formatDate.format(new Date(vehicle.createdAt))}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Last Synced</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.updatedAt ? formatDate.format(new Date(vehicle.updatedAt)) : '—'}
                </p>
              </div>
            </div>
            {vehicle.sourceUrl ? (
              <a
                href={vehicle.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-sm font-medium text-gold hover:underline"
              >
                <ExternalLink size={15} />
                Open {auctionSourceLabel}
              </a>
            ) : null}
            {sellerHighlights.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-textSecondary">Seller Highlights</p>
                <div className="flex flex-wrap gap-2">
                  {sellerHighlights.map((highlight) => (
                    <span
                      key={highlight}
                      className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-textPrimary"
                    >
                      {highlight}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Vehicle Profile</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="flex items-start gap-3">
              <Hash size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Lot #</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.lotNumber}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Car size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">VIN</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.vin ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Location</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.location ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileText size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Title Code</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.titleCode ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Hash size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Odometer</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.odometer ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Auction Date</p>
                <p className="text-sm font-medium text-textPrimary">
                  {vehicle.auctionDate ? formatDate.format(new Date(vehicle.auctionDate)) : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <DollarSign size={16} className="mt-0.5 text-textSecondary" />
              <div>
                <p className="text-sm text-textSecondary">Damage</p>
                <p className="text-sm font-medium text-textPrimary">{vehicle.damage ?? '—'}</p>
              </div>
            </div>
          </div>
          {vehicle.description ? (
            <div className="mt-4 rounded-lg border border-border bg-background p-3">
              <p className="text-sm text-textSecondary">Notes</p>
              <p className="mt-1 text-sm text-textPrimary">{vehicle.description}</p>
            </div>
          ) : null}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Purchase Ledger</h2>
          {vehicle.purchase ? (
            <>
              <div className="grid gap-4 md:grid-cols-4">
                <div>
                  <p className="text-sm text-textSecondary">Final Price</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">
                    {usd.format(Number(vehicle.purchase.finalPrice))}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Fees</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">
                    {usd.format(Number(vehicle.purchase.fees))}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Total Cost</p>
                  <p className="mt-1 text-lg font-semibold text-gold">
                    {usd.format(Number(vehicle.purchase.totalCost))}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-textSecondary">Recorded At</p>
                  <p className="mt-1 text-lg font-semibold text-textPrimary">
                    {formatDate.format(new Date(vehicle.purchase.createdAt))}
                  </p>
                </div>
              </div>

              {invoiceSummary ? (
                <div className="mt-6 space-y-4 border-t border-border pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-textPrimary">Billing Snapshot</p>
                      <p className="text-sm text-textSecondary">
                        Invoice totals and posted payment progress for this purchase.
                      </p>
                    </div>
                    <StatusBadge
                      label={invoiceSummary.status.replace(/_/g, ' ')}
                      tone={invoiceToneMap[invoiceSummary.status] ?? 'muted'}
                    />
                  </div>
                  <div className="grid gap-4 md:grid-cols-4 xl:grid-cols-5">
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Total</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">
                        {usd.format(Number(invoiceSummary.total))}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Amount Paid</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">
                        {usd.format(invoiceSummary.amountPaid)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Balance Due</p>
                      <p className="mt-1 text-lg font-semibold text-gold">
                        {usd.format(invoiceSummary.balanceDue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Number</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">
                        {invoiceSummary.externalInvoiceNo ?? 'Internal draft'}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Payments Recorded</p>
                      <p className="mt-1 text-lg font-semibold text-textPrimary">
                        {invoiceSummary.paymentsCount}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Subtotal</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">
                        {invoiceSummary.subtotal == null
                          ? '—'
                          : usd.format(Number(invoiceSummary.subtotal))}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Invoice Fees</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">
                        {invoiceSummary.fees == null
                          ? '—'
                          : usd.format(Number(invoiceSummary.fees))}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-textSecondary">Due Date</p>
                      <p className="mt-1 text-base font-medium text-textPrimary">
                        {invoiceSummary.dueAt
                          ? formatDate.format(new Date(invoiceSummary.dueAt))
                          : 'Open'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-textSecondary">
                  Billing totals have not been attached to this purchase yet.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-textSecondary">
              Purchase pricing has not been recorded yet for this inventory record.
            </p>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Assignment</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-sm text-textSecondary">Dealer</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.dealer?.name ?? '—'}
                </p>
                <p className="text-xs text-textSecondary">{vehicle.dealerId}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Broker</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.broker?.user.name ?? '—'}
                </p>
                <p className="text-xs text-textSecondary">
                  {vehicle.broker?.brokerCode
                    ? `Code ${vehicle.broker.brokerCode}`
                    : vehicle.brokerId}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.customer?.user.name ?? '—'}
                </p>
                <p className="text-xs text-textSecondary">
                  {vehicle.customer?.customerCode
                    ? `Code ${vehicle.customer.customerCode}`
                    : vehicle.customerId}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Auction Account</p>
                <p className="mt-1 text-sm font-medium text-textPrimary">
                  {vehicle.auctionAccount?.platform?.toUpperCase() ??
                    vehicle.platform.toUpperCase()}
                </p>
                <p className="text-xs text-textSecondary">
                  {vehicle.auctionAccount?.id ?? vehicle.auctionAccountId ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Inventory Record ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">{vehicle.id}</p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Broker ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                  {vehicle.brokerId}
                </p>
              </div>
              <div>
                <p className="text-sm text-textSecondary">Customer ID</p>
                <p className="mt-1 break-all text-sm font-medium text-textPrimary">
                  {vehicle.customerId}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Context</h2>
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-3">
                <ShieldCheck size={16} className="mt-0.5 text-textSecondary" />
                <div>
                  <p className="text-sm font-medium text-textPrimary">Purchased inventory view</p>
                  <p className="text-sm text-textSecondary">
                    This record is presented as owned inventory. Live bidding workflows and broad
                    status management are intentionally kept off this page.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-background p-3">
                <div>
                  <p className="text-sm font-medium text-textPrimary">Current record status</p>
                  <p className="text-sm text-textSecondary">Visible for audit context only.</p>
                </div>
                <StatusBadge
                  label={inventoryStatusLabel}
                  tone={vehicle.status === 'won' ? 'success' : statusToneMap[vehicle.status]}
                />
              </div>
            </div>
          </Card>
        </div>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Auction Activity</h2>
          {bids.length === 0 ? (
            <p className="text-sm text-textSecondary">
              No auction activity is attached to this purchased inventory record.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-separate border-spacing-0 text-left text-sm">
                <thead>
                  <tr>
                    {['Amount', 'Status', 'Broker', 'Recorded', 'Bid ID'].map((h) => (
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
                        {usd.format(Number(bid.amount))}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge
                          label={bid.status}
                          tone={
                            bid.status === 'won'
                              ? 'success'
                              : bid.status === 'lost' || bid.status === 'outbid'
                                ? 'danger'
                                : bid.status === 'submitted'
                                  ? 'highlight'
                                  : bid.status === 'cancelled'
                                    ? 'warning'
                                    : 'muted'
                          }
                        />
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.broker?.user.name ?? '—'}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {formatDate.format(new Date(bid.createdAt))}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {bid.id}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </AppShell>
  );
}
