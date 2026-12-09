import type { Browser, Page } from 'puppeteer';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface';
import type { AuctionAutomationAccount } from '../auction-accounts.service';
import type { CopartPublicSearchResponse } from '../copart-session.service';

export const DEFAULT_COPART_SEARCH_LIMIT = 24;
const VIEWPORT_WIDTH = 1440;
const VIEWPORT_HEIGHT = 900;

export function buildPublicCopartSearchUrl(query: string): string {
  return `https://www.copart.com/lotSearchResults?free=true&query=${encodeURIComponent(query)}`;
}

export type CopartInventorySearchContext = {
  logger: { log(message: string): void; warn(message: string): void };
  scraperUserAgent?: string | null;
  getExecutablePath: () => string;
  createAuthenticatedSession: (
    account: AuctionAutomationAccount,
    options: { linkedByUser?: { id: string; email: string } },
  ) => Promise<{ browser: Browser; page: Page } | null>;
  launchBrowser: (
    executablePath: string,
    viewportWidth: number,
    viewportHeight: number,
  ) => Promise<Browser>;
  createConfiguredPage: (
    browser: Browser,
    options: { viewportWidth: number; viewportHeight: number; userAgent?: string },
  ) => Promise<Page>;
  safeGoto: (page: Page, url: string, options: Record<string, unknown>) => Promise<unknown>;
};

export async function searchCopartInventoryPage(
  context: CopartInventorySearchContext,
  query: string,
  limit = DEFAULT_COPART_SEARCH_LIMIT,
  account?: AuctionAutomationAccount,
  actor?: AuthUser,
): Promise<CopartPublicSearchResponse> {
  const trimmedQuery = query.trim();

  if (trimmedQuery.length < 2) {
    throw new Error('Enter at least 2 characters to search Copart inventory');
  }

  const safeLimit = Math.min(Math.max(Math.trunc(limit) || DEFAULT_COPART_SEARCH_LIMIT, 1), 24);
  const userAgent = context.scraperUserAgent || undefined;
  const executablePath = context.getExecutablePath();
  const authenticatedSession = account
    ? await context.createAuthenticatedSession(account, {
        linkedByUser: actor ? { id: actor.id, email: actor.email } : undefined,
      })
    : null;
  const browser =
    authenticatedSession?.browser ??
    (await context.launchBrowser(executablePath, VIEWPORT_WIDTH, VIEWPORT_HEIGHT));
  const page =
    authenticatedSession?.page ??
    (await context.createConfiguredPage(browser, {
      viewportWidth: VIEWPORT_WIDTH,
      viewportHeight: VIEWPORT_HEIGHT,
      userAgent,
    }));
  const targetUrl = buildPublicCopartSearchUrl(trimmedQuery);

  try {
    await context.safeGoto(page, targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page
      .waitForSelector('table.p-datatable-table tbody tr, h3', { timeout: 20000 })
      .catch(() => undefined);

    return await page.evaluate(
      (searchQuery: string, rowLimit: number) => {
        const normalize = (value: unknown) =>
          String(value ?? '')
            .replace(/\s+/g, ' ')
            .trim();
        const normalizeLines = (value: string | null | undefined) =>
          String(value ?? '')
            .split('\n')
            .map((line) => normalize(line))
            .filter(Boolean);
        const toAbsoluteUrl = (value: string | null) => {
          if (!value) {
            return null;
          }

          try {
            return new URL(value, location.href).toString();
          } catch {
            return value;
          }
        };
        const parseLotNumber = (value: string | null) => value?.match(/(\d{6,})/)?.[1] ?? null;
        const parseMoney = (value: string | null) => {
          if (!value) {
            return null;
          }

          const match = value.replace(/,/g, '').match(/\$\s*([0-9]+(?:\.[0-9]+)?)/);
          return match ? Number(match[1]) : null;
        };
        const readCellText = (cell: Element | undefined) =>
          normalize((cell as HTMLElement | undefined)?.innerText ?? cell?.textContent ?? '');
        const readCellLines = (cell: Element | undefined) =>
          normalizeLines((cell as HTMLElement | undefined)?.innerText ?? cell?.textContent ?? '');

        const headingText =
          Array.from(document.querySelectorAll('h1, h2, h3'))
            .map((node) => normalize(node.textContent))
            .find((text) => /search results for:/i.test(text)) ?? null;
        const table =
          document.querySelector('table.p-datatable-table') ??
          Array.from(document.querySelectorAll('table')).find(
            (candidate) => candidate.querySelectorAll('tbody tr td').length > 0,
          ) ??
          null;
        const rows = table
          ? Array.from(table.querySelectorAll('tbody tr')).filter(
              (row) => row.querySelectorAll('td').length > 0,
            )
          : [];

        const results = rows
          .slice(0, rowLimit)
          .map((row) => {
            const cells = Array.from(row.querySelectorAll('td'));
            const lotInfoCell = cells[1];
            const vehicleInfoCell = cells[2];
            const conditionCell = cells[3];
            const saleInfoCell = cells[4];
            const bidsCell = cells[5];

            const lotLink = row.querySelector('a[href*="/lot/"]') as HTMLAnchorElement | null;
            const detailLinks = Array.from(
              row.querySelectorAll('a[href*="/lot/"]'),
            ) as HTMLAnchorElement[];
            const titleLink =
              detailLinks.find((link) => /^\d{4}\s+/i.test(normalize(link.textContent))) ?? lotLink;
            const imageElement = row.querySelector('img') as HTMLImageElement | null;

            const lotInfoLines = readCellLines(lotInfoCell);
            const vehicleInfoLines = readCellLines(vehicleInfoCell);
            const conditionLines = readCellLines(conditionCell);
            const saleInfoLines = readCellLines(saleInfoCell);
            const bidsText = readCellText(bidsCell);
            const sourceUrl = toAbsoluteUrl(
              titleLink?.getAttribute('href') ?? lotLink?.getAttribute('href') ?? null,
            );
            const lotNumber =
              parseLotNumber(readCellText(lotInfoCell)) ?? parseLotNumber(sourceUrl);
            const title =
              normalize(titleLink?.textContent) ||
              lotInfoLines.find((line) => /^\d{4}\s+/i.test(line)) ||
              null;
            const titleType = conditionLines.find((line) => /title/i.test(line)) ?? null;
            const damage = conditionLines.find((line) => /damage/i.test(line)) ?? null;
            const odometer = vehicleInfoLines.find((line) => /odometer/i.test(line)) ?? null;
            const estimatedRetailLine =
              vehicleInfoLines.find((line) => /estimated retail value/i.test(line)) ?? null;
            const currentBidLine = /current bid/i.test(bidsText) ? bidsText : null;

            return {
              lotNumber: lotNumber ?? '',
              title,
              sourceUrl,
              imageUrl: toAbsoluteUrl(
                imageElement?.getAttribute('src') ??
                  imageElement?.getAttribute('data-src') ??
                  imageElement?.getAttribute('srcset')?.split(',')[0]?.trim().split(' ')[0] ??
                  null,
              ),
              location: saleInfoLines[0] ?? null,
              saleInfo: saleInfoLines.length > 0 ? saleInfoLines.join(' | ') : null,
              titleType,
              damage,
              odometer,
              estimatedRetailValue: parseMoney(estimatedRetailLine),
              currentBid: parseMoney(currentBidLine),
            };
          })
          .filter((entry) => entry.lotNumber);

        return {
          query: searchQuery,
          searchResultsLabel: headingText,
          results,
        };
      },
      trimmedQuery,
      safeLimit,
    );
  } finally {
    await browser.close().catch(() => undefined);
  }
}
