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
import { LandedCostCalculator } from '@/components/shared/landed-cost-calculator';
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
            <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.2em]">
              Inventory Status
            </p>
            <p className="text-textPrimary text-2xl font-semibold">
              {inventoryStatusLabel === 'purchased' ? 'Purchased' : inventoryStatusLabel}
            </p>
            <p className="text-textSecondary text-sm">
              This record stays in the purchased inventory view, not the live bidding queue.
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.2em]">
              Platform
            </p>
            <p className="text-textPrimary text-2xl font-semibold">
              {vehicle.platform.toUpperCase()}
            </p>
            <p className="text-textSecondary text-sm">Auction source for the acquired vehicle.</p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.2em]">
              Est. Value
            </p>
            <p className="text-textPrimary text-2xl font-semibold">
              {vehicle.estimatedValue != null ? usd.format(vehicle.estimatedValue) : '—'}
            </p>
            <p className="text-textSecondary text-sm">
              Current estimated market value attached to this inventory record.
            </p>
          </Card>
          <Card className="space-y-2 p-5">
            <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.2em]">
              Recorded
            </p>
            <p className="text-textPrimary text-2xl font-semibold">{purchaseRecordedDate}</p>
            <p className="text-textSecondary text-sm">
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
                  <h2 className="text-textPrimary text-base font-semibold">AI Pre-Bid Readiness</h2>
                </div>
                <p className="text-textSecondary mt-2 text-sm">{aiPreBidChecklist.summary}</p>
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
            <p className="text-textSecondary mt-4 text-xs">{aiPreBidChecklist.disclaimer}</p>
          </Card>
        ) : null}

        {canPlacePreBid ? (
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5">
            <div>
              <h2 className="text-textPrimary text-base font-semibold">Pre-bid</h2>
              <p className="text-textSecondary mt-1 text-sm">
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
                  <h2 className="text-textPrimary text-base font-semibold">AI Lot Review</h2>
                  <span className="border-brandBlueLight text-brandBlue bg-card rounded-full border px-2 py-0.5 text-xs font-semibold">
                    {aiLotReview.confidence}% data confidence
                  </span>
                  {aiLotReview.providerStatus === 'available' ? (
                    <span className="border-success/30 bg-successLight text-successDark rounded-full border px-2 py-0.5 text-xs font-semibold">
                      NVIDIA research added
                    </span>
                  ) : null}
                </div>
                <p className="text-textSecondary mt-2 max-w-3xl text-sm">
                  {aiLotReview.disclaimer}
                </p>
              </div>
              <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="border-border bg-card rounded-lg border px-3 py-2">
                  <p className="text-textSecondary text-xs">Suggested ceiling</p>
                  <p className="text-textPrimary mt-1 text-sm font-semibold">
                    {aiLotReview.suggestedBidCeiling == null
                      ? 'Unavailable'
                      : usd.format(aiLotReview.suggestedBidCeiling)}
                  </p>
                </div>
                <div className="border-border bg-card rounded-lg border px-3 py-2">
                  <p className="text-textSecondary text-xs">Estimated value</p>
                  <p className="text-textPrimary mt-1 text-sm font-semibold">
                    {aiLotReview.estimatedValue == null
                      ? 'Unavailable'
                      : usd.format(aiLotReview.estimatedValue)}
                  </p>
                </div>
                <div className="border-border bg-card rounded-lg border px-3 py-2">
                  <p className="text-textSecondary text-xs">Purchase margin</p>
                  <p className="text-textPrimary mt-1 text-sm font-semibold">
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
                  <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.16em]">
                    Research summary
                  </p>
                  <p className="text-textPrimary mt-2 text-sm">{aiLotReview.narrative.summary}</p>
                </div>
                <div>
                  <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.16em]">
                    Cautions
                  </p>
                  {aiLotReview.narrative.cautions.length ? (
                    <ul className="text-textPrimary mt-2 space-y-1 text-sm">
                      {aiLotReview.narrative.cautions.map((caution) => (
                        <li key={caution}>• {caution}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-textSecondary mt-2 text-sm">
                      No additional cautions returned.
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-textSecondary text-xs font-semibold uppercase tracking-[0.16em]">
                    Verify next
                  </p>
                  {aiLotReview.narrative.nextSteps.length ? (
                    <ul className="text-textPrimary mt-2 space-y-1 text-sm">
                      {aiLotReview.narrative.nextSteps.map((nextStep) => (
                        <li key={nextStep}>• {nextStep}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-textSecondary mt-2 text-sm">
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
              <p className="text-textSecondary mt-4 text-sm">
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
                  <h2 className="text-textPrimary text-base font-semibold">AI Scrape Audit</h2>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${scrapeStatusTone[aiScrapeAudit.status]}`}
                  >
                    {aiScrapeAudit.status.replace('-', ' ')}
                  </span>
                </div>
                <p className="text-textSecondary mt-2 text-sm">{aiScrapeAudit.disclaimer}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="border-border bg-background rounded-lg border px-3 py-2">
                  <p className="text-textSecondary text-xs">Quality score</p>
                  <p className="text-textPrimary mt-1 text-sm font-semibold">
                    {aiScrapeAudit.score}/100
                  </p>
                </div>
                <div className="border-border bg-background rounded-lg border px-3 py-2">
                  <p className="text-textSecondary text-xs">Recommended action</p>
                  <p className="text-textPrimary mt-1 text-sm font-semibold capitalize">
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
              <p className="text-textSecondary mt-4 text-sm">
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
              <div className="bg-background text-textSecondary flex h-full min-h-72 flex-col items-center justify-center gap-3 p-6 text-center sm:min-h-96">
                <ImageIcon size={28} />
                <div>
                  <p className="text-textPrimary text-sm font-medium">No lot photos saved yet</p>
                  <p className="text-textSecondary text-sm">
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
              <p className="text-textSecondary text-sm">
                Primary lot metadata captured from the auction source.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-textSecondary text-sm">Lot Number</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">{vehicle.lotNumber}</p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Auction Account</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.auctionAccount?.platform?.toUpperCase() ??
                    vehicle.platform.toUpperCase()}{' '}
                  · {vehicle.auctionAccount?.id ?? vehicle.auctionAccountId ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Sale Title</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.saleTitle ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Seller</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.sellerName ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Record Created</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {formatDate.format(new Date(vehicle.createdAt))}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Last Synced</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.updatedAt ? formatDate.format(new Date(vehicle.updatedAt)) : '—'}
                </p>
              </div>
            </div>
            {vehicle.sourceUrl ? (
              <a
                href={vehicle.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-gold inline-flex items-center gap-2 text-sm font-medium hover:underline"
              >
                <ExternalLink size={15} />
                Open {auctionSourceLabel}
              </a>
            ) : null}
            {sellerHighlights.length > 0 ? (
              <div className="space-y-2">
                <p className="text-textSecondary text-sm">Seller Highlights</p>
                <div className="flex flex-wrap gap-2">
                  {sellerHighlights.map((highlight) => (
                    <span
                      key={highlight}
                      className="border-border bg-background text-textPrimary rounded-full border px-3 py-1 text-xs font-medium"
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
              <Hash size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Lot #</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.lotNumber}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Car size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">VIN</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.vin ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Location</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.location ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileText size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Title Code</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.titleCode ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Hash size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Odometer</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.odometer ?? '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Auction Date</p>
                <p className="text-textPrimary text-sm font-medium">
                  {vehicle.auctionDate ? formatDate.format(new Date(vehicle.auctionDate)) : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <DollarSign size={16} className="text-textSecondary mt-0.5" />
              <div>
                <p className="text-textSecondary text-sm">Damage</p>
                <p className="text-textPrimary text-sm font-medium">{vehicle.damage ?? '—'}</p>
              </div>
            </div>
          </div>
          {vehicle.description ? (
            <div className="border-border bg-background mt-4 rounded-lg border p-3">
              <p className="text-textSecondary text-sm">Notes</p>
              <p className="text-textPrimary mt-1 text-sm">{vehicle.description}</p>
            </div>
          ) : null}
        </Card>

        <LandedCostCalculator
          initialBid={vehicle.estimatedValue != null ? Number(vehicle.estimatedValue) : 5000}
          vin={vehicle.vin}
          year={vehicle.year}
          odometer={vehicle.odometer}
          damage={vehicle.damage}
          titleCode={vehicle.titleCode}
          estimatedRetailValue={
            vehicle.estimatedValue != null ? Number(vehicle.estimatedValue) : null
          }
        />

        <Card className="p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold">Purchase Ledger</h2>
          {vehicle.purchase ? (
            <>
              <div className="grid gap-4 md:grid-cols-4">
                <div>
                  <p className="text-textSecondary text-sm">Final Price</p>
                  <p className="text-textPrimary mt-1 text-lg font-semibold">
                    {usd.format(Number(vehicle.purchase.finalPrice))}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary text-sm">Fees</p>
                  <p className="text-textPrimary mt-1 text-lg font-semibold">
                    {usd.format(Number(vehicle.purchase.fees))}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary text-sm">Total Cost</p>
                  <p className="text-gold mt-1 text-lg font-semibold">
                    {usd.format(Number(vehicle.purchase.totalCost))}
                  </p>
                </div>
                <div>
                  <p className="text-textSecondary text-sm">Recorded At</p>
                  <p className="text-textPrimary mt-1 text-lg font-semibold">
                    {formatDate.format(new Date(vehicle.purchase.createdAt))}
                  </p>
                </div>
              </div>

              {invoiceSummary ? (
                <div className="border-border mt-6 space-y-4 border-t pt-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-textPrimary text-sm font-medium">Billing Snapshot</p>
                      <p className="text-textSecondary text-sm">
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
                      <p className="text-textSecondary text-sm">Invoice Total</p>
                      <p className="text-textPrimary mt-1 text-lg font-semibold">
                        {usd.format(Number(invoiceSummary.total))}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Amount Paid</p>
                      <p className="text-textPrimary mt-1 text-lg font-semibold">
                        {usd.format(invoiceSummary.amountPaid)}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Balance Due</p>
                      <p className="text-gold mt-1 text-lg font-semibold">
                        {usd.format(invoiceSummary.balanceDue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Invoice Number</p>
                      <p className="text-textPrimary mt-1 text-lg font-semibold">
                        {invoiceSummary.externalInvoiceNo ?? 'Internal draft'}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Payments Recorded</p>
                      <p className="text-textPrimary mt-1 text-lg font-semibold">
                        {invoiceSummary.paymentsCount}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    <div>
                      <p className="text-textSecondary text-sm">Invoice Subtotal</p>
                      <p className="text-textPrimary mt-1 text-base font-medium">
                        {invoiceSummary.subtotal == null
                          ? '—'
                          : usd.format(Number(invoiceSummary.subtotal))}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Invoice Fees</p>
                      <p className="text-textPrimary mt-1 text-base font-medium">
                        {invoiceSummary.fees == null
                          ? '—'
                          : usd.format(Number(invoiceSummary.fees))}
                      </p>
                    </div>
                    <div>
                      <p className="text-textSecondary text-sm">Due Date</p>
                      <p className="text-textPrimary mt-1 text-base font-medium">
                        {invoiceSummary.dueAt
                          ? formatDate.format(new Date(invoiceSummary.dueAt))
                          : 'Open'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-textSecondary mt-4 text-sm">
                  Billing totals have not been attached to this purchase yet.
                </p>
              )}
            </>
          ) : (
            <p className="text-textSecondary text-sm">
              Purchase pricing has not been recorded yet for this inventory record.
            </p>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Assignment</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-textSecondary text-sm">Dealer</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.dealer?.name ?? '—'}
                </p>
                <p className="text-textSecondary text-xs">{vehicle.dealerId}</p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Broker</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.broker?.user.name ?? '—'}
                </p>
                <p className="text-textSecondary text-xs">
                  {vehicle.broker?.brokerCode
                    ? `Code ${vehicle.broker.brokerCode}`
                    : vehicle.brokerId}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Customer</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.customer?.user.name ?? '—'}
                </p>
                <p className="text-textSecondary text-xs">
                  {vehicle.customer?.customerCode
                    ? `Code ${vehicle.customer.customerCode}`
                    : vehicle.customerId}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Auction Account</p>
                <p className="text-textPrimary mt-1 text-sm font-medium">
                  {vehicle.auctionAccount?.platform?.toUpperCase() ??
                    vehicle.platform.toUpperCase()}
                </p>
                <p className="text-textSecondary text-xs">
                  {vehicle.auctionAccount?.id ?? vehicle.auctionAccountId ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Inventory Record ID</p>
                <p className="text-textPrimary mt-1 break-all text-sm font-medium">{vehicle.id}</p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Broker ID</p>
                <p className="text-textPrimary mt-1 break-all text-sm font-medium">
                  {vehicle.brokerId}
                </p>
              </div>
              <div>
                <p className="text-textSecondary text-sm">Customer ID</p>
                <p className="text-textPrimary mt-1 break-all text-sm font-medium">
                  {vehicle.customerId}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-base font-semibold">Inventory Context</h2>
            <div className="space-y-3">
              <div className="border-border bg-background flex items-start gap-3 rounded-lg border p-3">
                <ShieldCheck size={16} className="text-textSecondary mt-0.5" />
                <div>
                  <p className="text-textPrimary text-sm font-medium">Purchased inventory view</p>
                  <p className="text-textSecondary text-sm">
                    This record is presented as owned inventory. Live bidding workflows and broad
                    status management are intentionally kept off this page.
                  </p>
                </div>
              </div>
              <div className="border-border bg-background flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-textPrimary text-sm font-medium">Current record status</p>
                  <p className="text-textSecondary text-sm">Visible for audit context only.</p>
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
            <p className="text-textSecondary text-sm">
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
                        className="border-border text-textSecondary border-b px-3 py-3 text-xs font-semibold uppercase tracking-wider"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bids.map((bid) => (
                    <tr key={bid.id} className="hover:bg-background/70 transition-colors">
                      <td className="border-border text-textPrimary border-b px-3 py-3 font-medium">
                        {usd.format(Number(bid.amount))}
                      </td>
                      <td className="border-border border-b px-3 py-3">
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
                      <td className="border-border text-textSecondary border-b px-3 py-3">
                        {bid.broker?.user.name ?? '—'}
                      </td>
                      <td className="border-border text-textSecondary border-b px-3 py-3">
                        {formatDate.format(new Date(bid.createdAt))}
                      </td>
                      <td className="border-border text-textSecondary border-b px-3 py-3">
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
