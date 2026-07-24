'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronRight, ExternalLink, Loader2, MapPin, RefreshCw } from 'lucide-react';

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
  const endpoint = `/auction-accounts/${accountId}/copart-auction-calendar?attempt=${retryNonce}`;
  const { data, loading, error, errorInfo } = useGet<AuctionCalendarResponse>(endpoint, [
    retryNonce,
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
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRetryNonce((current) => current + 1)}
          className="gap-2"
          disabled={loading}
        >
          <RefreshCw className={cn('h-4 w-4', loading ? 'animate-spin' : '')} />
          Refresh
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

                <div className="divide-y divide-border">
                  {day.entries.map((entry, index) => {
                    const label =
                      entry.saleName ||
                      [entry.location, entry.yardNumber && `Yard ${entry.yardNumber}`]
                        .filter(Boolean)
                        .join(' - ') ||
                      'Copart Auction';
                    const subtitle = [
                      entry.laneName && `Lane ${entry.laneName}`,
                      entry.yardNumber && `Yard ${entry.yardNumber}`,
                      entry.itemCount && `${entry.itemCount} items`,
                    ]
                      .filter(Boolean)
                      .join(' | ');

                    return (
                      <button
                        key={`${entry.yardNumber ?? 'yard'}-${entry.laneName ?? 'lane'}-${index}`}
                        type="button"
                        onClick={() => {
                          if (entry.viewListUrl && onSelectSaleList) {
                            onSelectSaleList(entry);
                          }
                        }}
                        className={cn(
                          'group grid w-full grid-cols-[1fr_auto] gap-3 px-5 py-4 text-left transition-colors',
                          entry.viewListUrl
                            ? 'hover:bg-primaryLight/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold'
                            : 'cursor-default',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-semibold text-textPrimary">
                              {label}
                            </p>
                            <span
                              className={cn(
                                'rounded border px-1.5 py-0.5 text-xs font-medium',
                                stateStyles[entry.auctionState],
                              )}
                            >
                              {stateLabels[entry.auctionState]}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs text-textSecondary">
                            {subtitle || 'Details unavailable'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-textSecondary">
                            {entry.saleTime ? (
                              <span className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5">
                                <CalendarDays className="h-3 w-3" />
                                {entry.saleTime}
                              </span>
                            ) : null}
                            {entry.location ? (
                              <span className="inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5">
                                <MapPin className="h-3 w-3" />
                                {entry.location}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-right">
                          {entry.viewListUrl ? (
                            <>
                              <span className="text-xs font-semibold text-textSecondary">
                                View lots
                              </span>
                              <ChevronRight className="h-4 w-4 text-textSecondary transition-transform group-hover:translate-x-0.5" />
                            </>
                          ) : entry.primaryUrl ? (
                            <a
                              href={entry.primaryUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-textSecondary hover:text-gold"
                              onClick={(e) => e.stopPropagation()}
                              title="Open auction on Copart"
                            >
                              <ExternalLink size={16} />
                            </a>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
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
