import type { Browser, Page } from 'puppeteer';

import type { CopartPageSnapshot } from '../auction-accounts.service';
import { buildCopartLotUrl, buildCopartSaleTitle } from './copart-parsing';
import { randomDelay } from './copart-delay';
import { extractCopartLotDetail } from './copart-lot-detail';
import type { CopartLotDetail } from './copart-lot-detail';

export type EnrichSnapshotsContext = {
  logger: { warn: (message: string) => void };
  safeGoto: (
    page: Page,
    url: string,
    options: { waitUntil: 'domcontentloaded'; timeout: number },
  ) => Promise<unknown>;
  isRecoverablePageNavigationError: (error: unknown) => boolean;
  createConfiguredPage: (
    browser: Browser,
    options: { viewportWidth?: number; viewportHeight?: number },
  ) => Promise<Page>;
};

export async function enrichPageSnapshotsWithLotDetails(
  context: EnrichSnapshotsContext,
  page: any,
  pageSnapshots: CopartPageSnapshot[],
  options: { onlyWhenMissingImage?: boolean } = {},
): Promise<CopartPageSnapshot[]> {
  const lotTargets = Array.from(
    new Map(
      pageSnapshots
        .flatMap((snapshot) => snapshot.rows)
        .map((row) => {
          const lotNumber =
            typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;
          const currentImageUrl =
            typeof row.normalized?.imageUrl === 'string' ? row.normalized.imageUrl : row.imageUrl;

          if (!lotNumber || (options.onlyWhenMissingImage && currentImageUrl)) {
            return null;
          }

          const sourceUrl = buildCopartLotUrl(lotNumber);

          return [lotNumber, { lotNumber, sourceUrl }] as const;
        })
        .filter(Boolean) as Array<readonly [string, { lotNumber: string; sourceUrl: string }]>,
    ).values(),
  );

  const detailsByLotNumber = new Map<string, CopartLotDetail>();
  let detailPage = page;

  for (const target of lotTargets) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await context.safeGoto(detailPage, target.sourceUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await randomDelay(1200, 2200);

        const detail = await extractCopartLotDetail(detailPage, target.lotNumber);

        detailsByLotNumber.set(target.lotNumber, detail);
        break;
      } catch (error) {
        if (attempt < 2 && context.isRecoverablePageNavigationError(error)) {
          const viewport =
            typeof detailPage?.viewport === 'function' ? detailPage.viewport() : null;

          context.logger.warn(
            `Recovering Copart lot-detail page after navigation failure for ${target.sourceUrl}: ${error instanceof Error ? error.message : error}`,
          );

          detailPage = await context.createConfiguredPage(detailPage.browser(), {
            viewportWidth: viewport?.width,
            viewportHeight: viewport?.height,
          });
          continue;
        }

        break;
      }
    }
  }

  return pageSnapshots.map((snapshot) => ({
    ...snapshot,
    rows: snapshot.rows.map((row) => {
      const lotNumber =
        typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;

      if (!lotNumber) {
        return row;
      }

      const detail = detailsByLotNumber.get(lotNumber);

      if (!detail) {
        return row;
      }

      const fallbackSaleTitle = buildCopartSaleTitle({
        year: typeof row.normalized?.year === 'number' ? row.normalized.year : null,
        make: typeof row.normalized?.make === 'string' ? row.normalized.make : null,
        model: typeof row.normalized?.model === 'string' ? row.normalized.model : null,
        auctionDate:
          typeof row.normalized?.auctionDate === 'string' ? row.normalized.auctionDate : null,
        location: typeof row.normalized?.location === 'string' ? row.normalized.location : null,
      });

      return {
        ...row,
        imageUrl: detail.imageUrl ?? row.imageUrl ?? null,
        primaryUrl: detail.sourceUrl ?? row.primaryUrl,
        normalized: {
          ...(row.normalized ?? {}),
          lotNumber: row.normalized?.lotNumber ?? detail.lotNumber,
          year:
            snapshot.key === 'sale-list' && detail.year !== null
              ? detail.year
              : (row.normalized?.year ?? null),
          make:
            snapshot.key === 'sale-list' && detail.make
              ? detail.make
              : (row.normalized?.make ?? null),
          model:
            snapshot.key === 'sale-list' && detail.model
              ? detail.model
              : (row.normalized?.model ?? null),
          vin:
            snapshot.key === 'sale-list' && detail.vin ? detail.vin : (row.normalized?.vin ?? null),
          location:
            snapshot.key === 'sale-list' && detail.location
              ? detail.location
              : (row.normalized?.location ?? null),
          titleCode:
            snapshot.key === 'sale-list' && detail.titleCode
              ? detail.titleCode
              : (row.normalized?.titleCode ?? null),
          damage:
            snapshot.key === 'sale-list' && detail.damage
              ? detail.damage
              : (row.normalized?.damage ?? null),
          odometer:
            snapshot.key === 'sale-list' && detail.odometer
              ? detail.odometer
              : (row.normalized?.odometer ?? null),
          estimatedValue:
            snapshot.key === 'sale-list' && detail.estimatedValue !== null
              ? detail.estimatedValue
              : (row.normalized?.estimatedValue ?? null),
          auctionDate:
            snapshot.key === 'sale-list' && detail.auctionDate
              ? detail.auctionDate
              : (row.normalized?.auctionDate ?? null),
          description:
            snapshot.key === 'sale-list' && detail.description
              ? detail.description
              : (row.normalized?.description ?? null),
          sourceUrl: detail.sourceUrl ?? row.normalized?.sourceUrl ?? row.primaryUrl,
          imageUrl: detail.imageUrl ?? row.normalized?.imageUrl ?? row.imageUrl ?? null,
          imageUrls:
            detail.imageUrls.length > 0
              ? detail.imageUrls
              : [detail.imageUrl ?? row.imageUrl ?? row.normalized?.imageUrl].filter(
                  (value): value is string => typeof value === 'string' && Boolean(value),
                ),
          sellerName: detail.sellerName,
          saleTitle: detail.saleTitle ?? fallbackSaleTitle,
          sellerHighlights: detail.sellerHighlights,
        },
      };
    }),
  }));
}
