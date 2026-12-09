import type { Page } from 'puppeteer';
import type { CopartPageRow, CopartPageSnapshot } from '../auction-accounts.service';
import { randomDelay } from './copart-delay';
import { extractSinglePageSnapshot } from './copart-page-extraction';
import type { CopartPageTarget } from './copart-page-extraction';
import { advanceCopartPagination, shouldContinueCopartPagination } from './copart-pagination';

const COPART_MAX_TABLE_PAGES = 25;

export type PaginatedSnapshotContext = {
  logger: { warn(message: string): void };
};

export async function extractPaginatedPageSnapshot(
  context: PaginatedSnapshotContext,
  page: Page,
  target: CopartPageTarget,
): Promise<CopartPageSnapshot> {
  let mergedSnapshot: CopartPageSnapshot | null = null;
  const seenRows = new Set<string>();
  const mergedRows: CopartPageRow[] = [];

  for (let pageIndex = 0; pageIndex < COPART_MAX_TABLE_PAGES; pageIndex += 1) {
    const snapshot = await extractSinglePageSnapshot(page, target);

    if (mergedSnapshot) {
      const previousSnapshot = mergedSnapshot;
      mergedSnapshot = {
        key: previousSnapshot.key,
        label: previousSnapshot.label,
        url: snapshot.url,
        headers:
          snapshot.headers.length >= previousSnapshot.headers.length
            ? snapshot.headers
            : previousSnapshot.headers,
        rows: previousSnapshot.rows,
        rowCount: Math.max(previousSnapshot.rowCount, snapshot.rowCount),
        emptyMessage:
          mergedRows.length > 0 || snapshot.rows.length > 0
            ? null
            : (previousSnapshot.emptyMessage ?? snapshot.emptyMessage),
      };
    } else {
      mergedSnapshot = snapshot;
    }

    for (const row of snapshot.rows) {
      const fingerprint = JSON.stringify([
        row.values,
        row.primaryUrl ?? null,
        row.viewListUrl ?? null,
        row.imageUrl ?? null,
      ]);
      if (seenRows.has(fingerprint)) {
        continue;
      }

      seenRows.add(fingerprint);
      mergedRows.push(row);
    }

    const baseSnapshot: CopartPageSnapshot = mergedSnapshot ?? snapshot;
    const collectedSnapshot: CopartPageSnapshot = {
      ...baseSnapshot,
      rows: mergedRows,
      rowCount: Math.max(baseSnapshot.rowCount, mergedRows.length),
      emptyMessage: mergedRows.length > 0 ? null : baseSnapshot.emptyMessage,
    };

    if (!shouldContinueCopartPagination(target.key, snapshot, mergedRows.length)) {
      return collectedSnapshot;
    }

    const advanced = await advanceCopartPagination(page, snapshot);
    if (!advanced) {
      context.logger.warn(
        `Stopped Copart pagination early for "${target.key}" after collecting ${mergedRows.length} of ${snapshot.rowCount} rows.`,
      );
      return collectedSnapshot;
    }

    await randomDelay(1200, 2200);
  }

  context.logger.warn(
    `Reached Copart pagination safety cap for "${target.key}" at ${COPART_MAX_TABLE_PAGES} pages.`,
  );

  return mergedSnapshot
    ? {
        ...mergedSnapshot,
        rows: mergedRows,
        rowCount: Math.max(mergedSnapshot.rowCount, mergedRows.length),
        emptyMessage: mergedRows.length > 0 ? null : mergedSnapshot.emptyMessage,
      }
    : {
        key: target.key,
        label: target.label,
        url: target.url,
        headers: [],
        rows: [],
        rowCount: 0,
        emptyMessage: null,
      };
}
