import type { Page } from 'puppeteer';

import { randomDelay } from './copart-delay';

import type { CopartPageSnapshot } from '../auction-accounts.service';
import type { CopartPageTarget } from './copart-page-extraction';

type SnapshotLogger = {
  debug: (message: string) => void;
  warn: (message: string) => void;
  log: (message: string) => void;
};

export type PageSnapshotsContext = {
  logger: SnapshotLogger;
  safeGoto: (
    page: Page,
    url: string,
    options: { waitUntil: 'domcontentloaded' | 'networkidle2'; timeout: number },
  ) => Promise<unknown>;
  extractPaginatedPageSnapshot: (
    page: Page,
    target: CopartPageTarget,
  ) => Promise<CopartPageSnapshot>;
};

export async function extractPageSnapshots(
  context: PageSnapshotsContext,
  page: any,
  pageTargets: CopartPageTarget[],
): Promise<CopartPageSnapshot[]> {
  const snapshots: CopartPageSnapshot[] = [];

  for (const target of pageTargets) {
    // Skip duplicate keys if we already got rows for this key
    const existingWithRows = snapshots.find((s) => s.key === target.key && s.rows.length > 0);
    if (existingWithRows) {
      context.logger.debug(
        `Skipping ${target.url} — already have ${existingWithRows.rows.length} rows for key "${target.key}"`,
      );
      continue;
    }

    const isG2Target = target.url.includes('g2auction.copart.com/g2/#/');
    await context.safeGoto(page, target.url, {
      waitUntil: isG2Target ? 'domcontentloaded' : 'networkidle2',
      timeout: 60000,
    });
    await randomDelay(1500, 2500);

    // For today's auctions, wait longer for SPA content to render
    if (target.key === 'todays-auctions') {
      try {
        await page.waitForFunction(
          (useG2Signals: boolean) => {
            const body = document.body?.innerText?.toLowerCase() ?? '';

            if (useG2Signals) {
              const g2Rows = document.querySelectorAll(
                '.list-view__row, .auction-lane-container, .widget-container, .lane-widget, [data-auction-id], [data-sale-id]',
              ).length;

              return (
                g2Rows > 0 ||
                body.includes('join auction') ||
                body.includes('no auctions available') ||
                body.includes('no live auctions') ||
                body.includes('later today')
              );
            }

            return (
              body.includes('lane') ||
              body.includes('auction') ||
              body.includes('lot') ||
              document.querySelectorAll('table tr').length > 1 ||
              document.querySelectorAll('a[href*="/lot/"]').length > 0 ||
              body.includes('no auctions available')
            );
          },
          { timeout: 15000 },
          isG2Target,
        );
        await randomDelay(2000, 3000);
      } catch {
        context.logger.warn(
          `Today's auctions page at ${target.url} did not render expected content within timeout`,
        );
      }
    }

    const snapshot = await context.extractPaginatedPageSnapshot(page, target);

    if (target.key === 'todays-auctions' && isG2Target) {
      const rowsWithYardAndLane = snapshot.rows.filter((row) => {
        const yard = row.values['Yard number'] || row.values['Yard Number'] || row.values['Yard'];
        const lane = row.values['Lane'] || row.values['Auction Lane'];
        return Boolean(yard && lane);
      }).length;

      const laneSamples = snapshot.rows
        .map((row) => {
          const yard = row.values['Yard number'] || row.values['Yard Number'] || row.values['Yard'];
          const lane = row.values['Lane'] || row.values['Auction Lane'];
          if (!yard || !lane) {
            return null;
          }

          return `${yard}-${lane}`;
        })
        .filter((value): value is string => Boolean(value))
        .slice(0, 8);

      context.logger.log(
        `G2 todays-auctions scrape from ${target.url}: rows=${snapshot.rows.length}, rowsWithYardAndLane=${rowsWithYardAndLane}, emptyMessage=${snapshot.emptyMessage ?? 'none'}, laneSamples=${laneSamples.join(', ') || 'none'}`,
      );
    }

    context.logger.log(
      `Page snapshot "${target.key}" from ${target.url}: ${snapshot.rows.length} rows, ${snapshot.headers.length} headers, emptyMessage=${snapshot.emptyMessage ?? 'none'}`,
    );
    snapshots.push(snapshot);
  }

  // Merge snapshots with the same key (e.g. todays-auctions from multiple URLs).
  // Keep the snapshot with the most rows; if both have rows, combine them.
  const mergedMap = new Map<string, CopartPageSnapshot>();
  for (const snapshot of snapshots) {
    const existing = mergedMap.get(snapshot.key);
    if (!existing) {
      mergedMap.set(snapshot.key, snapshot);
    } else if (existing.rows.length === 0 && snapshot.rows.length > 0) {
      mergedMap.set(snapshot.key, snapshot);
    } else if (existing.rows.length > 0 && snapshot.rows.length > 0) {
      const existingLots = new Set(existing.rows.map((r) => JSON.stringify(r.values)));
      const newRows = snapshot.rows.filter((r) => !existingLots.has(JSON.stringify(r.values)));
      mergedMap.set(snapshot.key, {
        ...existing,
        rows: [...existing.rows, ...newRows],
        rowCount: existing.rows.length + newRows.length,
      });
    }
  }

  return Array.from(mergedMap.values());
}
