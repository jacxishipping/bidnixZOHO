'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import Link from 'next/link';

import { useGet } from '@/hooks/useApi';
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
  engineType: string | null;
  cylinders: string | null;
  vin: string | null;
  odometerDescription: string | null;
  saleName: string | null;
  autoGrade: string | null;
  saleLight: string | null;
  announcements: string | null;
  itemNumber: string | null;
  myBid: number | null;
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
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[1800px] border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface border-b border-border text-xs uppercase tracking-wide text-textSecondary">
                  <th className="px-3 py-2.5 font-semibold">Lot #</th>
                  <th className="px-3 py-2.5 font-semibold">Est. Retail Value</th>
                  <th className="px-3 py-2.5 font-semibold">Sale Date</th>
                  <th className="px-3 py-2.5 font-semibold">Year</th>
                  <th className="px-3 py-2.5 font-semibold">Make</th>
                  <th className="px-3 py-2.5 font-semibold">Model</th>
                  <th className="px-3 py-2.5 font-semibold">Engine Type</th>
                  <th className="px-3 py-2.5 font-semibold">Cylinders</th>
                  <th className="px-3 py-2.5 font-semibold">VIN</th>
                  <th className="px-3 py-2.5 font-semibold">Title Code</th>
                  <th className="px-3 py-2.5 font-semibold">Odometer</th>
                  <th className="px-3 py-2.5 font-semibold">Odometer Desc</th>
                  <th className="px-3 py-2.5 font-semibold">Damage</th>
                  <th className="px-3 py-2.5 font-semibold">Current Bid</th>
                  <th className="px-3 py-2.5 font-semibold">My Bid</th>
                  <th className="px-3 py-2.5 font-semibold">Item #</th>
                  <th className="px-3 py-2.5 font-semibold">Sale Name</th>
                  <th className="px-3 py-2.5 font-semibold">Auto Grade</th>
                  <th className="px-3 py-2.5 font-semibold">Sale Light</th>
                  <th className="px-3 py-2.5 font-semibold">Announcements</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.lots.map((lot) => {
                  const lotHref = /^\d{6,}$/.test(lot.lotNumber)
                    ? `/vehicle-search/${lot.lotNumber}`
                    : '/vehicle-search';
                  return (
                    <tr key={lot.lotNumber} className="hover:bg-primaryLight/40">
                      <td className="px-3 py-2.5">
                        <Link href={lotHref} className="font-semibold text-gold hover:underline">
                          {lot.lotNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-textSecondary">
                        {formatMoney(lot.estimatedValue)}
                      </td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.auctionDate ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.year ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.make ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.model ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.engineType ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.cylinders ?? '—'}</td>
                      <td
                        className="max-w-[140px] truncate px-3 py-2.5 text-textSecondary"
                        title={lot.vin ?? ''}
                      >
                        {lot.vin ?? '—'}
                      </td>
                      <td
                        className="max-w-[160px] truncate px-3 py-2.5 text-textSecondary"
                        title={lot.titleCode ?? ''}
                      >
                        {lot.titleCode ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.odometer ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">
                        {lot.odometerDescription ?? '—'}
                      </td>
                      <td
                        className="max-w-[140px] truncate px-3 py-2.5 text-textSecondary"
                        title={lot.damage ?? ''}
                      >
                        {lot.damage ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-textPrimary">
                        {formatMoney(lot.currentBid)}
                      </td>
                      <td className="px-3 py-2.5 text-textSecondary">{formatMoney(lot.myBid)}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.itemNumber ?? '—'}</td>
                      <td
                        className="max-w-[140px] truncate px-3 py-2.5 text-textSecondary"
                        title={lot.saleName ?? ''}
                      >
                        {lot.saleName ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.autoGrade ?? '—'}</td>
                      <td className="px-3 py-2.5 text-textSecondary">{lot.saleLight ?? '—'}</td>
                      <td
                        className="max-w-[160px] truncate px-3 py-2.5 text-textSecondary"
                        title={lot.announcements ?? ''}
                      >
                        {lot.announcements ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Link
                          href={lotHref}
                          className="inline-flex items-center text-textSecondary hover:text-gold"
                          title="View details"
                        >
                          <ExternalLink size={16} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
