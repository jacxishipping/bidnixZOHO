import type { CookieParam, Page } from 'puppeteer';

import type { AppConfigService } from '../../../config/app-config.service';
import type {
  AuctionAccountsService,
  AuctionAutomationAccount,
  AuctionRunDetails,
  CopartPageSnapshot,
} from '../auction-accounts.service';
import type { CopartAuctionCalendarResponse } from '../copart-session.service';
import { scrapeCopartAuctionCalendar } from './copart-auction-calendar';
import { formatCookieForExtensionSchema, normalizeCopartCookies } from './copart-cookies';
import { extractDashboardData } from './copart-dashboard-extraction';
import { randomDelay } from './copart-delay';
import type { CopartPageTarget } from './copart-page-extraction';
import { extractPageSnapshots } from './copart-page-snapshots';
import { enrichPageSnapshotsWithLotDetails } from './copart-snapshot-enrichment';
import { syncCopartSnapshots } from './copart-snapshot-sync';

export type CopartSnapshotResult = {
  details: AuctionRunDetails;
  extractedData: string;
  enrichedPageSnapshots: CopartPageSnapshot[];
  auctionCalendar: CopartAuctionCalendarResponse | null;
};

export type CopartSnapshotCollectionContext = {
  logger: { log(message: string): void; warn(message: string): void };
  config: Pick<AppConfigService, 'copartDashboardUrl' | 'scraperExtractionSelectors'>;
  auctionAccountsService: Pick<AuctionAccountsService, 'saveSessionState' | 'updateRunMetadata'>;
  sessionTtlMs: number;
  pageTargets: CopartPageTarget[];
  normalizePageSnapshots(pageSnapshots: CopartPageSnapshot[]): CopartPageSnapshot[];
  logCopartSnapshotMetrics(accountId: string, pageSnapshots: CopartPageSnapshot[]): void;
  safeGoto(page: Page, targetUrl: string, options: Record<string, unknown>): Promise<unknown>;
  pageSnapshotsContext(): Parameters<typeof extractPageSnapshots>[0];
  snapshotSyncContext(): Parameters<typeof syncCopartSnapshots>[0];
  enrichSnapshotsContext(): Parameters<typeof enrichPageSnapshotsWithLotDetails>[0];
  auctionCalendarContext(): Parameters<typeof scrapeCopartAuctionCalendar>[1];
};

export async function collectAndPersistAccountSnapshot(
  context: CopartSnapshotCollectionContext,
  account: AuctionAutomationAccount,
  page: Page,
  options: {
    startedAt: Date;
    usedCachedSession: boolean;
    cookieExpiresAt: string | null;
    syncVehiclesAndBids: boolean;
    includeHistoricalData?: boolean;
    linkedByUserId?: string;
    linkedByUserEmail?: string;
  },
): Promise<CopartSnapshotResult> {
  const extraction = await extractDashboardData(page, context.config.scraperExtractionSelectors);
  const pageSnapshots = options.includeHistoricalData
    ? context.normalizePageSnapshots(
        await extractPageSnapshots(context.pageSnapshotsContext(), page, context.pageTargets),
      )
    : [];
  if (options.includeHistoricalData) {
    context.logCopartSnapshotMetrics(account.id, pageSnapshots);
  }
  const syncSummary = options.syncVehiclesAndBids
    ? await syncCopartSnapshots(
        context.snapshotSyncContext(),
        account.dealerId,
        account.id,
        pageSnapshots,
      )
    : undefined;
  const enrichedPageSnapshots = options.includeHistoricalData
    ? await enrichPageSnapshotsWithLotDetails(context.enrichSnapshotsContext(), page, pageSnapshots)
    : [];
  const extractedData = extraction.summary;

  // Scrape the auction calendar so it is available immediately after sync
  // without requiring a separate on-demand browser launch.
  let auctionCalendar: CopartAuctionCalendarResponse | null = null;
  if (options.includeHistoricalData) {
    try {
      auctionCalendar = await scrapeCopartAuctionCalendar(page, context.auctionCalendarContext());
      context.logger.log(
        `Auction calendar synced for account ${account.id}: ${auctionCalendar.totalEntries} entries across ${auctionCalendar.days.length} days`,
      );
    } catch (calendarError) {
      const calendarMessage =
        calendarError instanceof Error ? calendarError.message : String(calendarError);
      context.logger.warn(
        `Auction calendar sync failed for account ${account.id}: ${calendarMessage}`,
      );
    }
  }

  // Capture g2auction cookies by navigating to the auction dashboard URL.
  // Copart redirects authenticated users to the g2auction page and sets the
  // g2auction cookies (e.g. G2JSESSIONID) in the process. We persist the
  // merged cookie state (www.copart.com + g2auction.copart.com) back to the
  // database so subsequent "Join Live Auctions" clicks reuse it.
  try {
    const dashboardTargetUrl = `${context.config.copartDashboardUrl}?auctionDetails=23-CC`;
    await context.safeGoto(page, dashboardTargetUrl, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    // Allow redirects to settle so g2auction cookies are fully issued.
    await randomDelay(2000, 3500);

    const dashboardCookies = await page.cookies(context.config.copartDashboardUrl);
    const g2Cookies = await page
      .cookies('https://g2auction.copart.com/')
      .catch(() => [] as CookieParam[]);
    const mergedCookies = normalizeCopartCookies([...dashboardCookies, ...g2Cookies]);

    const cookieExpiresAt =
      options.cookieExpiresAt ?? new Date(Date.now() + context.sessionTtlMs).toISOString();

    await context.auctionAccountsService.saveSessionState(account.id, {
      savedAt: new Date().toISOString(),
      expiresAt: cookieExpiresAt,
      cookies: mergedCookies.map((cookie: CookieParam) => formatCookieForExtensionSchema(cookie)),
      copartEmail: account.email,
      ...(options.linkedByUserId
        ? {
            linkedByUserId: options.linkedByUserId,
            linkedByUserEmail: options.linkedByUserEmail,
            linkedAt: new Date().toISOString(),
          }
        : {}),
    });

    context.logger.log(
      `Captured g2auction cookies during sync for account ${account.id}: dashboardCookieCount=${dashboardCookies.length}, g2CookieCount=${g2Cookies.length}`,
    );
  } catch (g2CookieError) {
    const g2CookieMessage =
      g2CookieError instanceof Error ? g2CookieError.message : String(g2CookieError);
    context.logger.warn(
      `g2auction cookie capture failed for account ${account.id}: ${g2CookieMessage}`,
    );
  }

  const details: AuctionRunDetails = {
    platform: 'copart',
    authenticated: true,
    usedCachedSession: options.usedCachedSession,
    extractedData,
    currentUrl: page.url(),
    checkedAt: new Date().toISOString(),
    cookieExpiresAt: options.cookieExpiresAt,
    loginMode: options.usedCachedSession ? 'cached' : 'fresh',
    accountName: extraction.accountName,
    greeting: extraction.greeting,
    selectorHits: extraction.selectorHits,
    modules: extraction.modules,
    dashboardCounters: extraction.dashboardCounters,
    visibleSections: extraction.visibleSections,
    pageSnapshots: enrichedPageSnapshots,
    ...(syncSummary ? { syncSummary } : {}),
    ...(options.linkedByUserId ? { linkedByUserId: options.linkedByUserId } : {}),
    ...(options.linkedByUserEmail ? { linkedByUserEmail: options.linkedByUserEmail } : {}),
    auctionCalendar,
  };

  await context.auctionAccountsService.updateRunMetadata(account.id, {
    lastRunStatus: 'success',
    lastExtractedValue: extractedData,
    lastRunDetails: details,
    lastSessionExpiresAt: options.cookieExpiresAt ? new Date(options.cookieExpiresAt) : null,
    lastRunAt: options.startedAt,
  });

  return {
    details,
    extractedData,
    enrichedPageSnapshots,
    auctionCalendar,
  };
}
