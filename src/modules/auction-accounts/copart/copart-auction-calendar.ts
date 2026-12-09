import type { Page } from 'puppeteer';
import type {
  CopartAuctionCalendarDay,
  CopartAuctionCalendarEntry,
  CopartAuctionCalendarResponse,
} from '../copart-session.service';
import { randomDelay } from './copart-delay';

export type AuctionCalendarContext = {
  logger: { log(message: string): void; warn(message: string): void };
  safeGoto: (page: Page, url: string, options: Record<string, unknown>) => Promise<unknown>;
};

export async function scrapeCopartAuctionCalendar(
  page: Page,
  context: AuctionCalendarContext,
): Promise<CopartAuctionCalendarResponse> {
  const targetUrl = 'https://www.copart.com/auctionCalendar';

  context.logger.log(`Extracting auction calendar data from: ${targetUrl}`);
  await context.safeGoto(page, targetUrl, {
    waitUntil: 'networkidle2',
    timeout: 60000,
  });

  // The calendar is an SPA; wait for calendar grid cells or auction entries to render.
  try {
    await page.waitForFunction(
      () => {
        const body = document.body?.innerText?.toLowerCase() ?? '';
        const hasCalendarCells =
          document.querySelectorAll(
            '[class*="calendar"] [class*="day"], [class*="calendar-day"], .calendar-day, td[class*="day"], [data-date]',
          ).length > 0;
        const hasAuctionEntries =
          document.querySelectorAll(
            '[class*="auction"], [class*="lane"], [data-auction-id], [data-sale-id], a[href*="saleListResult"]',
          ).length > 0;
        return (
          hasCalendarCells ||
          hasAuctionEntries ||
          body.includes('auction calendar') ||
          body.includes('no auctions')
        );
      },
      { timeout: 20000 },
    );
  } catch {
    context.logger.warn(
      `Auction calendar page at ${targetUrl} did not render expected content within timeout`,
    );
  }

  await randomDelay(1500, 2500);

  const raw = await page.evaluate(() => {
    const normalize = (value: unknown) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const toAbsoluteUrl = (value: string | null | undefined) => {
      if (!value) {
        return null;
      }
      try {
        return new URL(value, location.href).toString();
      } catch {
        return value;
      }
    };

    type RawEntry = {
      yardNumber: string | null;
      laneName: string | null;
      saleName: string | null;
      saleTime: string | null;
      itemCount: string | null;
      location: string | null;
      viewListUrl: string | null;
      primaryUrl: string | null;
      dayKey: string | null;
    };

    const entries: RawEntry[] = [];

    // Strategy 1: Calendar grid cells. Each cell represents a day and contains
    // auction entries (links/cards). We group entries by their containing day cell.
    const dayCellSelectors = [
      '[class*="calendar"] [class*="day"]',
      '.calendar-day',
      'td[class*="day"]',
      '[data-date]',
      '[class*="calendar-day"]',
    ];

    const dayCells = Array.from(
      new Set(
        dayCellSelectors.flatMap((selector) => Array.from(document.querySelectorAll(selector))),
      ),
    );

    const extractDayKey = (cell: Element): string | null => {
      const dataDate = cell.getAttribute('data-date');
      if (dataDate) {
        return dataDate;
      }
      const text = normalize(cell.textContent);
      const dateMatch = text.match(
        /\b(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+ \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?)\b/,
      );
      return dateMatch?.[1] ?? text.slice(0, 40) ?? null;
    };

    const parseEntryFromElement = (element: Element, dayKey: string | null): RawEntry | null => {
      const text = normalize(element.textContent ?? '');
      const links = Array.from(element.querySelectorAll('a')).map((a) =>
        toAbsoluteUrl((a as HTMLAnchorElement).href),
      );

      const yardMatch = text.match(/(?:yard|auction\s*id|sale\s*id)\s*[:#]?\s*(\d{2,5})/i);
      const laneMatch = text.match(/\blane\s*[:#]?\s*([A-Za-z0-9-]+)/i);
      const timeMatch = text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?)\b/);
      const itemMatch = text.match(/(\d+(?:\s*,\s*\d+)*)\s+items?/i);

      const saleName =
        normalize(
          (
            element.querySelector(
              '.event__name, [data-uname*="branch" i], [class*="branch" i], [class*="yard" i], .location, .branch-name',
            ) as HTMLElement | null
          )?.innerText,
        ) || null;

      const viewListUrl = links.find((l) => l?.includes('saleListResult')) ?? null;
      const primaryUrl =
        links.find((l) => l?.includes('/g2/auctions.html')) ||
        links.find((l) => l?.includes('/g2/#/')) ||
        links.find((l) => l?.includes('auctionDetails=')) ||
        links[0] ||
        null;

      const yardNumber = yardMatch?.[1] ?? null;
      const laneName = laneMatch?.[1] ?? null;

      if (!yardNumber && !laneName && !saleName && !viewListUrl) {
        return null;
      }

      return {
        yardNumber,
        laneName,
        saleName,
        saleTime: timeMatch?.[1] ?? null,
        itemCount: itemMatch?.[1] ?? null,
        location: saleName,
        viewListUrl,
        primaryUrl,
        dayKey,
      };
    };

    if (dayCells.length > 0) {
      for (const cell of dayCells) {
        const dayKey = extractDayKey(cell);
        // Entries inside a day cell: links to sale lists, auction cards, or lane rows.
        const entryElements = Array.from(
          cell.querySelectorAll(
            'a[href*="saleListResult"], [class*="auction"], [class*="lane"], [data-auction-id], [data-sale-id], .event, [class*="event"]',
          ),
        );
        const seen = new Set<Element>();
        for (const entryEl of entryElements) {
          if (seen.has(entryEl)) {
            continue;
          }
          seen.add(entryEl);
          const parsed = parseEntryFromElement(entryEl, dayKey);
          if (parsed) {
            entries.push(parsed);
          }
        }
      }
    }

    // Strategy 2: Flat list/table of auction entries (no calendar grid). Each
    // row/card has a sale date column or attribute. Group by parsed date.
    if (entries.length === 0) {
      const flatSelectors = [
        'table tbody tr',
        '[class*="auction"] [class*="row"]',
        '[class*="lane"] [class*="row"]',
        '[class*="auction-card"]',
        '[class*="lane-card"]',
        '[class*="calendar"] [class*="item"]',
        '[data-auction-id]',
        '[data-sale-id]',
      ];
      const flatCandidates = Array.from(
        new Set(
          flatSelectors.flatMap((selector) => Array.from(document.querySelectorAll(selector))),
        ),
      );

      for (const candidate of flatCandidates) {
        const text = normalize(candidate.textContent ?? '');
        const dateMatch = text.match(
          /\b(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+ \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?)\b/,
        );
        const dayKey = dateMatch?.[1] ?? null;
        const parsed = parseEntryFromElement(candidate, dayKey);
        if (parsed) {
          entries.push(parsed);
        }
      }
    }

    // Deduplicate by yard+lane+dayKey+time
    const dedup = new Map<string, RawEntry>();
    for (const entry of entries) {
      const key = [
        entry.dayKey ?? '',
        entry.yardNumber ?? '',
        entry.laneName ?? '',
        entry.saleTime ?? '',
      ].join('|');
      if (!dedup.has(key)) {
        dedup.set(key, entry);
      }
    }

    return Array.from(dedup.values());
  });

  // Group entries into day buckets and classify auction state.
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const now = today.getTime();

  const classifyState = (
    dayKey: string | null,
    saleTime: string | null,
  ): CopartAuctionCalendarEntry['auctionState'] => {
    // If the day is today, classify by time.
    let isToday = false;
    if (dayKey) {
      const parsed = new Date(dayKey);
      if (!Number.isNaN(parsed.getTime())) {
        isToday = parsed.toISOString().slice(0, 10) === todayStr;
      }
    }

    if (isToday && saleTime) {
      const timeMatch = saleTime.match(/(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?/);
      if (timeMatch) {
        let hours = parseInt(timeMatch[1], 10);
        const minutes = parseInt(timeMatch[2], 10);
        const meridiem = timeMatch[3]?.toUpperCase();
        if (meridiem === 'PM' && hours < 12) {
          hours += 12;
        } else if (meridiem === 'AM' && hours === 12) {
          hours = 0;
        }
        const entryTime = new Date(today);
        entryTime.setHours(hours, minutes, 0, 0);
        if (entryTime.getTime() <= now) {
          return 'live-now';
        }
        return 'later-today';
      }
    }

    if (dayKey) {
      const parsed = new Date(dayKey);
      if (!Number.isNaN(parsed.getTime())) {
        if (parsed.toISOString().slice(0, 10) === todayStr) {
          return 'later-today';
        }
        if (parsed.getTime() > now) {
          return 'upcoming';
        }
      }
    }

    return 'unknown';
  };

  const dayMap = new Map<string, CopartAuctionCalendarDay>();
  for (const entry of raw) {
    const dayKey = entry.dayKey ?? 'Unscheduled';
    if (!dayMap.has(dayKey)) {
      dayMap.set(dayKey, {
        date: entry.dayKey,
        label: entry.dayKey,
        entries: [],
      });
    }

    const saleDate = entry.dayKey;
    dayMap.get(dayKey)!.entries.push({
      yardNumber: entry.yardNumber,
      laneName: entry.laneName,
      saleName: entry.saleName,
      saleDate,
      saleTime: entry.saleTime,
      itemCount: entry.itemCount,
      location: entry.location,
      auctionState: classifyState(entry.dayKey, entry.saleTime),
      viewListUrl: entry.viewListUrl,
      primaryUrl: entry.primaryUrl,
    });
  }

  // Sort days chronologically (unscheduled last).
  const days = Array.from(dayMap.values()).sort((a, b) => {
    if (!a.date && !b.date) {
      return 0;
    }
    if (!a.date) {
      return 1;
    }
    if (!b.date) {
      return -1;
    }
    const aTime = new Date(a.date).getTime();
    const bTime = new Date(b.date).getTime();
    if (Number.isNaN(aTime) && Number.isNaN(bTime)) {
      return a.date.localeCompare(b.date);
    }
    if (Number.isNaN(aTime)) {
      return 1;
    }
    if (Number.isNaN(bTime)) {
      return -1;
    }
    return aTime - bTime;
  });

  const totalEntries = days.reduce((sum, day) => sum + day.entries.length, 0);

  context.logger.log(
    `Auction calendar extraction complete: ${days.length} days, ${totalEntries} entries`,
  );

  return {
    sourceUrl: targetUrl,
    days,
    totalEntries,
    syncedAt: new Date().toISOString(),
  };
}
