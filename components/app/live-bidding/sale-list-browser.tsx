'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import Link from 'next/link';

import { useGet } from '@/hooks/useApi';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApiFallback } from '@/components/shared/api-fallback';

type SaleListLot = {
  lotNumber: string;
  year: number | null;
  make: string | null;
  model: string | null;
  location: string | null;
  auctionDate: string | null;
  odometer: string | null;
  titleCode: string | null;
  damage: string | null;
  estimatedValue: number | null;
  currentBid: number | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  auctionState: string | null;
};

type SaleListResponse = {
  details: {
    title: string;
    lane: string | null;
    start_time: string | null;
  };
  lots: SaleListLot[];
};

type SaleListBrowserProps = {
  accountId: string;
  viewListUrl: string;
  laneName: string | null;
  yardNumber: string | null;
  onBack: () => void;
};

export function SaleListBrowser({
  accountId,
  viewListUrl,
  laneName,
  yardNumber,
  onBack,
}: SaleListBrowserProps) {
  const [retryNonce, setRetryNonce] = useState(0);
  const endpoint = `/auction-accounts/${accountId}/copart-sale-list?url=${encodeURIComponent(viewListUrl)}&attempt=${retryNonce}`;
  const { data, loading, error, errorInfo } = useGet<SaleListResponse>(endpoint, [retryNonce]);
  const isTemporaryExtractionOutage = errorInfo?.status === 503;

  useEffect(() => {
    if (!isTemporaryExtractionOutage || retryNonce >= 3) {
      return;
    }

    const timer = window.setTimeout(() => {
      setRetryNonce((current) => current + 1);
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [isTemporaryExtractionOutage, retryNonce]);

  const formatMoney = (value: number | null) =>
    value == null ? 'N/A' : `$${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

  const pageTitle = useMemo(() => {
    if (data?.details?.title) return data.details.title;
    return [yardNumber, laneName].filter(Boolean).join(' - ') || 'Upcoming Auction Lots';
  }, [data, laneName, yardNumber]);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      {/* Header */}
      <div className="bg-surface flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            className="-ml-2 h-8 w-8 text-textSecondary hover:text-textPrimary"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h2 className="text-xl font-bold text-textPrimary">{pageTitle}</h2>
            {data?.details?.start_time ? (
              <p className="text-sm text-textSecondary">Starts {data.details.start_time}</p>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Badge className="text-sm">
            {data?.lots ? `${data.lots.length} Lots` : 'Loading...'}
          </Badge>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <div className="flex h-full flex-col items-center justify-center text-textSecondary">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p className="mt-4 text-sm">Securely extracting lots from Copart...</p>
          </div>
        ) : error ? (
          <div className="mx-auto max-w-lg">
            <ApiFallback
              title="Unable to load sale list"
              message={
                isTemporaryExtractionOutage
                  ? `Copart vehicle extraction is temporarily busy. Retrying automatically (${retryNonce}/3).`
                  : error
              }
            />
            <div className="mt-4 flex justify-center">
              <Button onClick={() => setRetryNonce((current) => current + 1)} variant="outline">
                Retry extraction
              </Button>
            </div>
          </div>
        ) : data?.lots && data.lots.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.lots.map((lot) => {
              const label =
                [lot.year, lot.make, lot.model].filter(Boolean).join(' ') || `Lot ${lot.lotNumber}`;
              return (
                <Card
                  key={lot.lotNumber}
                  className="flex flex-col overflow-hidden shadow-sm transition-shadow hover:shadow-md"
                >
                  <div className="relative aspect-video w-full bg-border/20">
                    {lot.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={lot.imageUrl} alt={label} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-sm text-textSecondary">
                        No Image
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <Link
                        href={
                          /^\d{6,}$/.test(lot.lotNumber)
                            ? `/vehicle-search/${lot.lotNumber}`
                            : '/vehicle-search'
                        }
                        className="font-semibold text-textPrimary hover:text-gold"
                      >
                        {label}
                      </Link>
                      <Link
                        href={
                          /^\d{6,}$/.test(lot.lotNumber)
                            ? `/vehicle-search/${lot.lotNumber}`
                            : '/vehicle-search'
                        }
                        className="shrink-0 text-textSecondary hover:text-gold"
                        title="View details"
                      >
                        <ExternalLink size={16} />
                      </Link>
                    </div>

                    <div className="mb-4 flex flex-wrap gap-1">
                      <span className="bg-surface rounded px-2 py-0.5 text-xs text-textSecondary">
                        Lot {lot.lotNumber}
                      </span>
                      {lot.location && (
                        <span
                          className="bg-surface max-w-[120px] truncate rounded px-2 py-0.5 text-xs text-textSecondary"
                          title={lot.location}
                        >
                          {lot.location}
                        </span>
                      )}
                    </div>

                    <div className="mt-auto space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-textSecondary">Est. Value:</span>
                        <span className="font-medium">{formatMoney(lot.estimatedValue)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-textSecondary">Current Bid:</span>
                        <span className="font-semibold text-textPrimary">
                          {formatMoney(lot.currentBid)}
                        </span>
                      </div>
                      {lot.damage && (
                        <div className="flex justify-between">
                          <span className="text-textSecondary">Damage:</span>
                          <span className="truncate pl-2 text-right" title={lot.damage}>
                            {lot.damage}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-textSecondary">
            <p className="text-sm">No lots were found for this auction.</p>
          </div>
        )}
      </div>
    </div>
  );
}
