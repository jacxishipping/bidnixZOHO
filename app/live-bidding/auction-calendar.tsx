'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronRight, ExternalLink, Loader2, RefreshCw } from 'lucide-react';

import { useGet } from '@/hooks/useApi';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ApiFallback } from '@/components/shared/api-fallback';
import { cn } from '@/lib/utils';

type AuctionCalendarEntry = {
  yardNumber: string | null;
  laneName: string | null;
  saleName: string | null;
  saleDate: string | null;
  saleTime: string | null;
  itemCount: string | null;
  location: string | null;
  auctionState: 'live-now' | 'later-today' | 'upcoming' | 'unknown';
  viewListUrl: string | null;
  primaryUrl: string | null;
};

type AuctionCalendarDay = {
  date: string | null;
  label: string | null;
  entries: AuctionCalendarEntry[];
};

type AuctionCalendarResponse = {
  sourceUrl: string;
  days: AuctionCalendarDay[];
  totalEntries: number;
  syncedAt: string | null;
};

type AuctionCalendarProps = {
  accountId: string;
  onSelectSaleList?: (entry: AuctionCalendarEntry) => void;
};

const stateStyles: Record<AuctionCalendarEntry['auctionState'], string> = {
  'live-now': 'bg-red-100 text-red-700 border-red-200',
  'later-today': 'bg-amber-100 text-amber-700 border-amber-200',
  upcoming: 'bg-blue-100 text-blue-700 border-blue-200',
  unknown: 'bg-gray-100 text-gray-600 border-gray-200',
};

const stateLabels: Record<AuctionCalendarEntry['auctionState'], string> = {
  'live-now': 'Live Now',
  'later-today': 'Later Today',
  upcoming: 'Upcoming',
  unknown: 'Scheduled',
};

const formatDayLabel = (day: AuctionCalendarDay) => {
  if (!day.date) {
    return day.label ?? 'Unscheduled';
  }
  const parsed = new Date(day.date);
  if (Number.isNaN(parsed.getTime())) {
    return day.label ?? day.date;
  }
  return parsed.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
};

const isSameDay = (dateStr: string | null) => {
  if (!dateStr) {
    return false;
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10);
};

export function AuctionCalendar({ accountId, onSelectSaleList }: AuctionCalendarProps) {
  const [retryNonce, setRetryNonce] = useState(0);
  const [forceRefresh, setForceRefresh] = useState(false);
  const endpoint = forceRefresh
    ? `/auction-accounts/${accountId}/copart-auction-calendar?refresh=true&attempt=${retryNonce}`
    : `/auction-accounts/${accountId}/copart-auction-calendar?attempt=${retryNonce}`;
  const { data, loading, error, errorInfo } = useGet<AuctionCalendarResponse>(endpoint, [
    retryNonce,
    forceRefresh,
  ]);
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

  const handleRefresh = () => {
    setForceRefresh(true);
    setRetryNonce((current) => current + 1);
  };

  const syncedLabel = data?.syncedAt
    ? `Synced ${new Date(data.syncedAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })}`
    : null;

  const sortedDays = useMemo(() => {
    if (!data?.days) {
      return [];
    }
    return [...data.days].sort((a, b) => {
      const aToday = isSameDay(a.date) ? 0 : 1;
      const bToday = isSameDay(b.date) ? 0 : 1;
      if (aToday !== bToday) {
        return aToday - bToday;
      }
      if (a.date && b.date) {
        const aTime = new Date(a.date).getTime();
        const bTime = new Date(b.date).getTime();
        if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) {
          return aTime - bTime;
        }
      }
      return (a.label ?? '').localeCompare(b.label ?? '');
    });
  }, [data?.days]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-gold" />
          <div>
            <h2 className="text-lg font-semibold text-textPrimary">Auction Calendar</h2>
            <p className="text-sm text-textSecondary">
              {data
                ? `${data.totalEntries} auction${data.totalEntries === 1 ? '' : 's'} across ${data.days.length} day${data.days.length === 1 ? '' : 's'}`
                : 'Loading upcoming Copart auctions...'}
            </p>
            {syncedLabel ? (
              <p className="mt-0.5 text-xs text-textSecondary">{syncedLabel}</p>
            ) : null}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          className="gap-2"
          disabled={loading}
        >
          <RefreshCw className={cn('h-4 w-4', loading ? 'animate-spin' : '')} />
          {forceRefresh ? 'Re-scraping...' : 'Refresh'}
        </Button>
      </div>

      {/* Body */}
      {loading ? (
        <Card className="flex min-h-[280px] items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3 text-sm font-medium text-textSecondary">
            <Loader2 className="h-8 w-8 animate-spin text-gold" />
            Securely extracting the auction calendar from Copart...
          </div>
        </Card>
      ) : error ? (
        <div className="mx-auto max-w-lg">
          <ApiFallback
            title="Unable to load auction calendar"
            message={
              isTemporaryExtractionOutage
                ? `Copart calendar extraction is temporarily busy. Retrying automatically (${retryNonce}/3).`
                : error
            }
          />
          <div className="mt-4 flex justify-center">
            <Button onClick={() => setRetryNonce((current) => current + 1)} variant="outline">
              Retry extraction
            </Button>
          </div>
        </div>
      ) : sortedDays.length === 0 ? (
        <Card className="p-8 text-center">
          <CalendarDays className="mx-auto mb-3 h-8 w-8 text-textSecondary" />
          <h3 className="text-lg font-semibold text-textPrimary">No calendar entries found</h3>
          <p className="mt-1 text-sm text-textSecondary">
            Copart has not published auction calendar data. Refresh and try again.
          </p>
        </Card>
      ) : (
        <div className="space-y-5">
          {sortedDays.map((day) => {
            const today = isSameDay(day.date);
            return (
              <Card key={day.date ?? day.label ?? Math.random()} className="overflow-hidden p-0">
                <div
                  className={cn(
                    'flex items-center justify-between border-b border-border px-5 py-3',
                    today ? 'bg-primaryLight/40' : 'bg-surface',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-textPrimary">
                      {formatDayLabel(day)}
                    </h3>
                    {today ? <Badge className="bg-gold/20 text-gold">Today</Badge> : null}
                  </div>
                  <span className="text-xs font-medium text-textSecondary">
                    {day.entries.length} auction{day.entries.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Tabular layout */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="bg-surface/60 border-b border-border text-xs uppercase tracking-wide text-textSecondary">
                        <th className="px-4 py-2.5 font-semibold">Sale Name</th>
                        <th className="px-4 py-2.5 font-semibold">Location</th>
                        <th className="px-4 py-2.5 font-semibold">Yard #</th>
                        <th className="px-4 py-2.5 font-semibold">Lane</th>
                        <th className="px-4 py-2.5 font-semibold">Sale Time</th>
                        <th className="px-4 py-2.5 font-semibold">Items</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {day.entries.map((entry, index) => {
                        const label = entry.saleName || entry.location || 'Copart Auction';
                        const clickable = Boolean(entry.viewListUrl && onSelectSaleList);
                        return (
                          <tr
                            key={`${entry.yardNumber ?? 'yard'}-${entry.laneName ?? 'lane'}-${index}`}
                            className={cn(
                              'transition-colors',
                              clickable
                                ? 'hover:bg-primaryLight/60 focus-within:bg-primaryLight/60 cursor-pointer'
                                : 'cursor-default',
                            )}
                            onClick={() => {
                              if (clickable) {
                                onSelectSaleList!(entry);
                              }
                            }}
                            tabIndex={clickable ? 0 : -1}
                            onKeyDown={(e) => {
                              if (clickable && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                onSelectSaleList!(entry);
                              }
                            }}
                          >
                            <td className="px-4 py-3 font-medium text-textPrimary">{label}</td>
                            <td className="px-4 py-3 text-textSecondary">
                              {entry.location ?? '—'}
                            </td>
                            <td className="px-4 py-3 text-textSecondary">
                              {entry.yardNumber ?? '—'}
                            </td>
                            <td className="px-4 py-3 text-textSecondary">
                              {entry.laneName ?? '—'}
                            </td>
                            <td className="px-4 py-3 text-textSecondary">
                              {entry.saleTime ?? '—'}
                            </td>
                            <td className="px-4 py-3 text-textSecondary">
                              {entry.itemCount ?? '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  'inline-block rounded border px-1.5 py-0.5 text-xs font-medium',
                                  stateStyles[entry.auctionState],
                                )}
                              >
                                {stateLabels[entry.auctionState]}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {entry.viewListUrl ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-gold">
                                  View lots
                                  <ChevronRight className="h-4 w-4" />
                                </span>
                              ) : entry.primaryUrl ? (
                                <a
                                  href={entry.primaryUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center text-textSecondary hover:text-gold"
                                  onClick={(e) => e.stopPropagation()}
                                  title="Open auction on Copart"
                                >
                                  <ExternalLink size={16} />
                                </a>
                              ) : (
                                <span className="text-xs text-textSecondary">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export type { AuctionCalendarEntry, AuctionCalendarResponse };
