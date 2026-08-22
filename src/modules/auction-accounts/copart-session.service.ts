import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { existsSync } from 'fs';
import * as bcrypt from 'bcrypt';
import { BidSource, BidStatus, Prisma, VehicleStatus } from '@prisma/client';
import puppeteer from 'puppeteer-extra';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import StealthPlugin = require('puppeteer-extra-plugin-stealth');
import type { CookieParam } from 'puppeteer';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { AiInsightsService } from '../ai-insights/ai-insights.service';
import { NotificationsService } from '../notifications/notifications.service';
import { BrowserlessCapacityService } from './browserless-capacity.service';

import {
  AuctionAutomationAccount,
  AuctionAccountsService,
  AuctionSessionState,
  CopartBidDiagnosticEntry,
  CopartBidExecutionAudit,
  AuctionRunDetails,
  CopartDashboardCounter,
  CopartDetectedModule,
  CopartPageRow,
  CopartPageSnapshot,
  CopartSelectorHit,
  CopartSyncSummary,
} from './auction-accounts.service';
import {
  BrowserlessViewerSessionResult,
  CopartLiveBrowserlessViewerService,
} from './copart-live-browserless-viewer.service';
import { CopartLiveProxyService } from './copart-live-proxy.service';
import { FinalizeCopartWebviewBidDto } from './dto/finalize-copart-webview-bid.dto';
import { GetCopartWebviewSessionDto } from './dto/get-copart-webview-session.dto';
import { PlaceCopartBidDto } from './dto/place-copart-bid.dto';
import { ValidateCopartWebviewBidDto } from './dto/validate-copart-webview-bid.dto';

puppeteer.use(StealthPlugin());

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const BROWSERLESS_PREWARM_TTL_MS = 10 * 60 * 1000;
const BROWSERLESS_KEEPWARM_LEASE_TTL_MS = 12 * 60 * 1000;
const BROWSERLESS_KEEPWARM_REFRESH_BUFFER_MS = 30 * 1000;
const ERROR_SCREENSHOT_PREFIX = 'error-copart';
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';
const COPART_SYNC_LOCK_TTL_SECONDS = 30 * 60;
const COPART_SYNC_LOCK_HEARTBEAT_INTERVAL_MS = 60 * 1000;
const COPART_SYNC_LOCK_STALE_AFTER_MS = 5 * 60 * 1000;
const BROWSERLESS_RETRY_DELAYS_MS = [1000, 2000, 5000] as const;
const LOGIN_SUCCESS_SELECTOR = 'button[data-uname="userMenuDropdown"]';
const COPART_PAGINATED_PAGE_KEYS = new Set(['my-bids', 'lots-won', 'sale-list']);
const COPART_MAX_TABLE_PAGES = 25;
const FALLBACK_BROWSER_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];

type CopartRunResult = {
  accountId: string;
  platform: 'copart';
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  lastRunStatus: string;
  details: AuctionRunDetails;
};

type CopartExtractionSnapshot = {
  summary: string;
  accountName: string | null;
  greeting: string | null;
  selectorHits: CopartSelectorHit[];
  modules: CopartDetectedModule[];
  dashboardCounters: CopartDashboardCounter[];
  visibleSections: string[];
};

type CopartPageTarget = {
  key: string;
  label: string;
  url: string;
};

export type CopartLotDetail = {
  lotNumber: string;
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  specifications?: Record<string, string>;
};

type AuthenticatedCopartSession = {
  browser: any;
  page: any;
  usedCachedSession: boolean;
  cookieExpiresAt: string | null;
};

type CopartSnapshotResult = {
  details: AuctionRunDetails;
  extractedData: string;
  enrichedPageSnapshots: CopartPageSnapshot[];
  auctionCalendar: CopartAuctionCalendarResponse | null;
};

type CopartBidExecutionResult = {
  accountId: string;
  vehicleId: string;
  lotNumber: string;
  amount: number;
  remoteAccepted: boolean;
  message: string;
  usedCachedSession: boolean;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  liveBidStatus: string | null;
  liveCurrentBid: number | null;
  liveMaxBid: number | null;
  localBidId: string;
  diagnostics: CopartBidDiagnosticEntry[];
  details: AuctionRunDetails;
};

type BrowserlessTokenSource = 'BROWSERLESS_TOKEN' | 'TOKEN' | 'default-fallback' | 'missing';

type BrowserlessDiagnosticsResult = {
  browserlessUrl: string | null;
  browserlessOrigin: string | null;
  tokenSource: BrowserlessTokenSource;
  tokenConfigured: boolean;
  tokenPreview: string | null;
  probe: {
    checkedAt: string;
    status: 'ok' | 'auth_failed' | 'unavailable' | 'error' | 'skipped';
    httpStatus: number | null;
    message: string;
    endpoint: string | null;
  };
};

type CopartSyncLockLease = {
  owner: string;
  lockValue: string;
};

export type CopartMobileSessionCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  expirationDate?: number | null;
  hostOnly?: boolean;
  httpOnly?: boolean;
  secure?: boolean;
  session?: boolean;
  storeId?: string | null;
  sameSite?: CookieParam['sameSite'] | 'strict' | 'lax' | 'none' | 'no_restriction' | null;
};

export type CopartMobileSessionResult = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  upstreamReferer: string | null;
  proxySessionId: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  cookieHeader: string;
  yardNumber: string | null;
  lane: string | null;
  cookies: CopartMobileSessionCookie[];
};

export type CopartBrowserlessViewerSessionResult = {
  accountId: string;
  dealerId: string;
  platform: 'copart';
  targetUrl: string;
  lotNumber: string | null;
  vehicleId: string | null;
  loginMode: 'cached' | 'fresh';
  cookieExpiresAt: string | null;
  viewerSessionId: string;
  viewerDevtoolsPath: string;
  viewerWebSocketPath: string;
  viewerFramePath: string;
  viewerInteractionPath: string;
  viewerStatusPath: string;
  viewerDebuggerVersion: string;
};

export type CopartSessionPrewarmResult = {
  status: 'warming' | 'ready';
};

type PrewarmedMobileSessionEntry = {
  key: string;
  promise: Promise<CopartMobileSessionResult>;
  session: CopartMobileSessionResult | null;
  expiresAtMs: number;
  claimed: boolean;
};

type PrewarmedBrowserlessViewerSessionEntry = {
  key: string;
  promise: Promise<CopartBrowserlessViewerSessionResult>;
  session: CopartBrowserlessViewerSessionResult | null;
  expiresAtMs: number;
  claimed: boolean;
};

type ContinuousBrowserlessViewerSessionLease = {
  key: string;
  request: ResolvedBrowserlessViewerRequest;
  leaseExpiresAtMs: number;
};

type ResolvedBrowserlessViewerRequest = {
  account: AuctionAutomationAccount;
  lotNumber: string | null;
  requestedTargetUrl: string;
  vehicleId: string | null;
  yardNumber: string | null;
  lane: string | null;
  linkedByUserId: string;
  linkedByUserEmail: string;
};

export type CopartMobileBidValidationResult = {
  accountId: string;
  vehicleId: string | null;
  lotNumber: string;
  amount: number;
  allowed: boolean;
  message: string;
  maxAllowedAmount: number | null;
  remainingDailyBids: number | null;
};

export type CopartPublicSearchResult = {
  lotNumber: string;
  title: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  location: string | null;
  saleInfo: string | null;
  titleType: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedRetailValue: number | null;
  currentBid: number | null;
};

export type CopartPublicSearchResponse = {
  query: string;
  searchResultsLabel: string | null;
  results: CopartPublicSearchResult[];
};

export type CopartAuctionCalendarEntry = {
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

export type CopartAuctionCalendarDay = {
  date: string | null;
  label: string | null;
  entries: CopartAuctionCalendarEntry[];
};

export type CopartAuctionCalendarResponse = {
  sourceUrl: string;
  days: CopartAuctionCalendarDay[];
  totalEntries: number;
  syncedAt: string | null;
};

const COPART_PAGE_TARGETS: CopartPageTarget[] = [
  { key: 'my-bids', label: 'My Bids', url: 'https://www.copart.com/myBids' },
  { key: 'lots-won', label: 'Lots Won', url: 'https://www.copart.com/lotsWon' },
  {
    key: 'todays-auctions',
    label: "Today's Auctions",
    url: 'https://www.copart.com/todaysAuction',
  },
];

const COPART_BID_TRIGGER_TEXT_PATTERNS = [
  'bid now',
  'place bid',
  'pre-bid',
  'submit bid',
  'join auction',
  'bid',
];
const COPART_BID_AMOUNT_PATTERNS = ['max bid', 'bid amount', 'your bid', 'pre-bid', 'my bid'];
const COPART_BID_SUBMIT_TEXT_PATTERNS = [
  'place bid',
  'submit bid',
  'continue',
  'review bid',
  'bid now',
];
const COPART_BID_CONFIRM_TEXT_PATTERNS = ['confirm', 'yes', 'submit', 'place bid', 'accept'];
const COPART_BID_SUCCESS_PATTERNS = [
  'your bid has been placed',
  'bid placed',
  'pre-bid submitted',
  'you are winning',
  'current bid',
];
const COPART_BID_ERROR_PATTERNS = [
  'invalid bid',
  'minimum bid',
  'enter a valid',
  'unable to place bid',
  'not eligible',
  'error',
];
const COPART_LOGIN_ENTRY_TEXT_PATTERNS = ['member', 'sign in', 'login'];

const randomDelay = (min: number, max: number) =>
  new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (max - min + 1)) + min));

@Injectable()
export class CopartSessionService {
  private readonly logger = new Logger(CopartSessionService.name);
  private readonly prewarmedMobileSessions = new Map<string, PrewarmedMobileSessionEntry>();
  private readonly prewarmedBrowserlessViewerSessions = new Map<
    string,
    PrewarmedBrowserlessViewerSessionEntry
  >();
  private readonly continuousBrowserlessViewerSessionLeases = new Map<
    string,
    ContinuousBrowserlessViewerSessionLease
  >();
  private readonly continuousBrowserlessViewerRefreshTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly continuouslyRefreshingBrowserlessViewerSessions = new Set<string>();

  constructor(
    private readonly auctionAccountsService: AuctionAccountsService,
    private readonly configService: AppConfigService,
    private readonly redisCache: RedisCacheService,
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
    private readonly notificationsService: NotificationsService,
    private readonly browserlessCapacity: BrowserlessCapacityService,
    private readonly copartLiveBrowserlessViewerService: CopartLiveBrowserlessViewerService,
    private readonly copartLiveProxyService: CopartLiveProxyService,
  ) {}

  async scrapeSaleList(accountId: string, url: string, actor: AuthUser) {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException('Sale list scraping is only supported for Copart accounts');
    }

    const session = await this.createAuthenticatedSession(account, {
      linkedByUser: { id: actor.id, email: actor.email },
    });

    try {
      this.logger.log(`Extracting sale list data from: ${url}`);
      await this.safeGoto(session.page, url, { waitUntil: 'networkidle2', timeout: 60000 });
      await randomDelay(1500, 2500);

      // We use the existing `extractTableRows` logic we already have for other lists.
      // But we just fetch that exact page and return its table parsing result.
      const snapshot = await this.extractPageSnapshots(session.page, [
        {
          key: 'sale-list',
          label: 'Sale List Extract',
          url: url,
        },
      ]);

      const normalizedSnapshots = this.normalizePageSnapshots(snapshot);
      const enrichedSnapshots = await this.enrichPageSnapshotsWithLotDetails(
        session.page,
        normalizedSnapshots,
        {
          onlyWhenMissingImage: true,
        },
      );
      const rows = enrichedSnapshots[0]?.rows ?? [];

      const extractSaleListLotNumber = (row: CopartPageRow, index: number) => {
        const lotCandidates = [
          row.normalized?.lotNumber,
          row.values['Lot #'],
          row.values['Lot Number'],
          row.values['Lot'],
          row.values['Item #'],
          row.values['Item Number'],
          row.primaryUrl?.match(/\/lot\/(\d{4,})/)?.[1] ?? null,
          row.primaryUrl ?? null,
          ...Object.values(row.values),
        ];

        for (const candidate of lotCandidates) {
          const lotNumber = this.parseLotNumber(
            typeof candidate === 'string' ? candidate : undefined,
          );
          if (lotNumber) {
            return lotNumber;
          }
        }

        const fallbackLabel =
          row.values['Lot #'] ||
          row.values['Lot'] ||
          row.values['Item #'] ||
          row.values['Item Number'] ||
          row.primaryUrl ||
          null;

        return fallbackLabel ? fallbackLabel.replace(/\s+/g, ' ').trim() : `row-${index + 1}`;
      };

      const parsedRows = rows
        .map((row, index) => {
          const normalized = row.normalized ?? {};
          const lotNumber = extractSaleListLotNumber(row, index);
          const normalizedLocation =
            typeof normalized.location === 'string' ? normalized.location : null;
          const normalizedTitleCode =
            typeof normalized.titleCode === 'string' ? normalized.titleCode : null;
          const normalizedOdometer =
            typeof normalized.odometer === 'string' ? normalized.odometer : null;
          const normalizedVin = typeof normalized.vin === 'string' ? normalized.vin : null;
          const normalizedYear = typeof normalized.year === 'number' ? normalized.year : null;
          const normalizedMake = typeof normalized.make === 'string' ? normalized.make : null;
          const normalizedModel = typeof normalized.model === 'string' ? normalized.model : null;
          const normalizedEstimatedValue =
            typeof normalized.estimatedValue === 'number' ? normalized.estimatedValue : null;
          const normalizedCurrentBid =
            typeof normalized.currentBid === 'number' ? normalized.currentBid : null;
          const normalizedAuctionDateDisplay =
            typeof normalized.auctionDate === 'string'
              ? this.formatCopartSaleDate(normalized.auctionDate)
              : null;
          const damage =
            (typeof normalized.damage === 'string' ? normalized.damage : null) ||
            row.values['Damage'] ||
            row.values['Primary Damage'] ||
            null;
          const estRetailMatch = (
            row.values['Est. Retail Value'] ||
            row.values['Retail Value'] ||
            ''
          ).match(/\$[\d,]+(?:\.\d{2})?/);
          const estRetail =
            normalizedEstimatedValue ??
            (estRetailMatch ? parseInt(estRetailMatch[0].replace(/[^0-9]/g, ''), 10) : null);
          const currentBidMatch = (row.values['Current Bid'] || '').match(/\$[\d,]+(?:\.\d{2})?/);
          const currentBid =
            normalizedCurrentBid ??
            (currentBidMatch ? parseInt(currentBidMatch[0].replace(/[^0-9]/g, ''), 10) : null);

          const lotInfo = row.values['Lot Info'] || row.values['Lot'] || null;
          const vehicleInfo =
            row.values['Vehicle Info'] ||
            row.values['Vehicle'] ||
            (normalizedMake || row.values['Make']
              ? `${normalizedYear || row.values['Year'] || ''} ${normalizedMake || row.values['Make'] || ''} ${normalizedModel || row.values['Model'] || ''}`.trim()
              : null);
          const condition = row.values['Condition'] || row.values['Conditions'] || null;
          const saleInfo = row.values['Sale Info'] || row.values['Sale Date'] || null;
          const engineType =
            row.values['Engine'] || row.values['Engine Type'] || row.values['Engine type'] || null;
          const cylinders = row.values['Cylinders'] || row.values['Cyl'] || null;
          const vin = row.values['VIN'] || row.values['Vin'] || null;
          const odometerDescription =
            row.values['Odometer Description'] ||
            row.values['Odometer Desc'] ||
            row.values['Odom Branded'] ||
            null;
          const saleName = row.values['Sale Name'] || row.values['Sale name'] || null;
          const autoGrade = row.values['Auto Grade'] || row.values['Grade'] || null;
          const saleLight = row.values['Sale Light'] || row.values['SaleLight'] || null;
          const announcements = row.values['Announcements'] || row.values['Announcement'] || null;
          const itemNumber = row.values['Item #'] || row.values['Item Number'] || null;
          const myBidMatch = (row.values['My Bid'] || '').match(/\$[\d,]+(?:\.\d{2})?/);
          const myBid = myBidMatch ? parseInt(myBidMatch[0].replace(/[^0-9]/g, ''), 10) : null;

          return {
            lotNumber,
            lotInfo,
            vehicleInfo,
            condition,
            saleInfo: saleInfo || normalizedAuctionDateDisplay,
            location: normalizedLocation || row.values['Location'] || lotInfo,
            year: normalizedYear ?? (parseInt(row.values['Year'] || '', 10) || null),
            make: normalizedMake || row.values['Make'] || null,
            model: normalizedModel || row.values['Model'] || null,
            damage,
            titleCode:
              normalizedTitleCode || row.values['Title'] || row.values['Title Type'] || null,
            odometer: normalizedOdometer || row.values['Odometer'] || null,
            estimatedRetailValue: estRetail,
            currentBid,
            primaryUrl: /^\d{6,}$/.test(lotNumber) ? this.buildCopartLotUrl(lotNumber) : null,
            sourceUrl: /^\d{6,}$/.test(lotNumber) ? this.buildCopartLotUrl(lotNumber) : null,
            imageUrl:
              row.imageUrl ??
              (typeof row.normalized?.imageUrl === 'string' ? row.normalized.imageUrl : null),
            engineType,
            cylinders,
            vin: normalizedVin || vin,
            odometerDescription,
            saleName,
            autoGrade,
            saleLight,
            announcements,
            itemNumber,
            myBid,
          };
        })
        .filter((entry) => /^\d{6,}$/.test(entry.lotNumber));

      const lotsByNumber = new Map<string, (typeof parsedRows)[number]>();
      for (const row of parsedRows) {
        const existing = lotsByNumber.get(row.lotNumber);
        const existingFieldCount = existing
          ? Object.values(existing).filter((value) => value !== null && value !== '').length
          : 0;
        const rowFieldCount = Object.values(row).filter(
          (value) => value !== null && value !== '',
        ).length;

        if (!existing || rowFieldCount > existingFieldCount) {
          lotsByNumber.set(row.lotNumber, row);
        }
      }
      const uniqueParsedRows = Array.from(lotsByNumber.values());

      const snapshotLabel = enrichedSnapshots[0]?.label ?? null;
      const detailsTitle = snapshotLabel || 'Copart Sale List';

      return {
        details: {
          title: detailsTitle,
          lane: null,
          start_time: null,
        },
        lots: uniqueParsedRows.map((row) => ({
          lotNumber: row.lotNumber,
          year: row.year,
          make: row.make,
          model: row.model,
          location: row.location,
          auctionDate: row.saleInfo,
          odometer: row.odometer,
          titleCode: row.titleCode,
          damage: row.damage,
          estimatedValue: row.estimatedRetailValue,
          currentBid: row.currentBid,
          sourceUrl: row.sourceUrl,
          imageUrl: row.imageUrl,
          auctionState: row.condition,
          engineType: row.engineType,
          cylinders: row.cylinders,
          vin: row.vin,
          odometerDescription: row.odometerDescription,
          saleName: row.saleName,
          autoGrade: row.autoGrade,
          saleLight: row.saleLight,
          announcements: row.announcements,
          itemNumber: row.itemNumber,
          myBid: row.myBid,
          aiReview: AiInsightsService.createDeterministicReview({
            lotNumber: row.lotNumber,
            year: row.year,
            make: row.make,
            model: row.model,
            vin: row.vin,
            location: row.location,
            titleCode: row.titleCode,
            damage: row.damage,
            odometer: row.odometer,
            estimatedValue: row.estimatedRetailValue,
            description: row.announcements ?? row.condition,
            imageUrls: row.imageUrl ? [row.imageUrl] : [],
          }),
        })),
        rowCount: uniqueParsedRows.length,
        rows: uniqueParsedRows,
      };
    } finally {
      await session.browser.close().catch(() => {});
    }
  }

  async scrapeAuctionCalendar(
    accountId: string,
    actor: AuthUser,
  ): Promise<CopartAuctionCalendarResponse> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException(
        'Auction calendar scraping is only supported for Copart accounts',
      );
    }

    const session = await this.createAuthenticatedSession(account, {
      linkedByUser: { id: actor.id, email: actor.email },
    });

    try {
      return await this.scrapeAuctionCalendarPage(session.page);
    } finally {
      await session.browser.close().catch(() => {});
    }
  }

  private async scrapeAuctionCalendarPage(page: any): Promise<CopartAuctionCalendarResponse> {
    const targetUrl = 'https://www.copart.com/auctionCalendar';

    this.logger.log(`Extracting auction calendar data from: ${targetUrl}`);
    await this.safeGoto(page, targetUrl, {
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
      this.logger.warn(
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

    this.logger.log(
      `Auction calendar extraction complete: ${days.length} days, ${totalEntries} entries`,
    );

    return {
      sourceUrl: targetUrl,
      days,
      totalEntries,
      syncedAt: new Date().toISOString(),
    };
  }

  async searchAuthenticatedInventory(
    accountId: string,
    actor: AuthUser,
    query: string,
    limit = 24,
  ): Promise<CopartPublicSearchResponse> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException('Authenticated inventory search is only supported for Copart');
    }

    return this.searchCopartInventory(query, limit, account, actor);
  }

  async searchPublicInventory(query: string, limit = 24): Promise<CopartPublicSearchResponse> {
    return this.searchCopartInventory(query, limit);
  }

  private async searchCopartInventory(
    query: string,
    limit = 24,
    account?: AuctionAutomationAccount,
    actor?: AuthUser,
  ): Promise<CopartPublicSearchResponse> {
    const trimmedQuery = query.trim();

    if (trimmedQuery.length < 2) {
      throw new BadRequestException('Enter at least 2 characters to search Copart inventory');
    }

    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 24, 1), 24);
    const userAgent = this.configService.scraperUserAgent || DEFAULT_USER_AGENT;
    const executablePath = this.resolveBrowserExecutablePath();
    const viewportWidth = 1440;
    const viewportHeight = 900;
    const authenticatedSession = account
      ? await this.createAuthenticatedSession(account, {
          linkedByUser: actor ? { id: actor.id, email: actor.email } : undefined,
        })
      : null;
    const browser =
      authenticatedSession?.browser ??
      (await this.launchBrowser(executablePath, viewportWidth, viewportHeight));
    const page =
      authenticatedSession?.page ??
      (await this.createConfiguredPage(browser, {
        viewportWidth,
        viewportHeight,
        userAgent,
      }));
    const targetUrl = this.buildPublicCopartSearchUrl(trimmedQuery);

    try {
      await this.safeGoto(page, targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page
        .waitForSelector('table.p-datatable-table tbody tr, h3', { timeout: 20000 })
        .catch(() => undefined);
      await randomDelay(1200, 2200);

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
              const imageCell = cells[0];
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
                detailLinks.find((link) => /^\d{4}\s+/i.test(normalize(link.textContent))) ??
                lotLink;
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

  async fetchAuthenticatedLotDetail(
    accountId: string,
    actor: AuthUser,
    lotNumber: string,
  ): Promise<CopartLotDetail> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException('Authenticated lot detail is only supported for Copart');
    }

    return this.fetchCopartLotDetail(lotNumber, account, actor);
  }

  async fetchPublicLotDetail(lotNumber: string): Promise<CopartLotDetail> {
    return this.fetchCopartLotDetail(lotNumber);
  }

  private async fetchCopartLotDetail(
    lotNumber: string,
    account?: AuctionAutomationAccount,
    actor?: AuthUser,
  ): Promise<CopartLotDetail> {
    const userAgent = this.configService.scraperUserAgent || DEFAULT_USER_AGENT;
    const executablePath = this.resolveBrowserExecutablePath();
    const viewportWidth = 1440;
    const viewportHeight = 900;
    const authenticatedSession = account
      ? await this.createAuthenticatedSession(account, {
          linkedByUser: actor ? { id: actor.id, email: actor.email } : undefined,
        })
      : null;
    const browser =
      authenticatedSession?.browser ??
      (await this.launchBrowser(executablePath, viewportWidth, viewportHeight));
    const page =
      authenticatedSession?.page ??
      (await this.createConfiguredPage(browser, {
        viewportWidth,
        viewportHeight,
        userAgent,
      }));
    const targetUrl = this.buildCopartLotUrl(lotNumber);

    try {
      await this.safeGoto(page, targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await this.waitForCopartGalleryReadiness(page, lotNumber);

      let detail = await this.extractCopartLotDetail(page, lotNumber);
      let imageUrls = this.collectLotDetailGalleryImages(detail);

      if (imageUrls.length <= 1) {
        await this.safeGoto(page, targetUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await this.waitForCopartGalleryReadiness(page, lotNumber, {
          requireStructuredImages: true,
        });
        detail = await this.extractCopartLotDetail(page, lotNumber);
        imageUrls = this.collectLotDetailGalleryImages(detail);
      }

      return {
        ...detail,
        sourceUrl: targetUrl,
        imageUrl: imageUrls[0] ?? detail.imageUrl ?? null,
        imageUrls,
      };
    } finally {
      await browser.close().catch(() => undefined);
    }
  }

  async verifyAndStoreCookies(accountId: string, actor: AuthUser): Promise<void> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException('Verification is only supported for Copart accounts');
    }

    const startedAt = new Date();

    await this.auctionAccountsService.clearSessionState(account.id);

    let session;
    try {
      this.logger.log(
        `Allowing 120 seconds to complete any OTP or Captcha verification for ${account.email}...`,
      );
      session = await this.createAuthenticatedSession(account, {
        isVerification: true,
        linkedByUser: { id: actor.id, email: actor.email },
      });
      await this.collectAndPersistAccountSnapshot(account, session.page, {
        startedAt,
        usedCachedSession: session.usedCachedSession,
        cookieExpiresAt: session.cookieExpiresAt,
        syncVehiclesAndBids: true,
        linkedByUserId: actor.id,
        linkedByUserEmail: actor.email,
      });
      this.logger.log(`Successfully verified Copart account ${account.id}`);
    } catch (e) {
      if (e instanceof Error) {
        this.logger.error(`Account Verification Failed: ${e.message}`, e.stack);
      }
      throw new BadRequestException(
        'Failed to verify account credentials. Please ensure they are correct.',
      );
    } finally {
      if (session?.browser) {
        try {
          await session.browser.close();
        } catch {
          // ignore
        }
      }
    }
  }

  async getMobileSessionForActor(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<CopartMobileSessionResult> {
    const request = await this.resolveMobileSessionRequest(dto, actor);
    const prewarmKey = this.buildMobileSessionPrewarmKey(request.account.id, actor.id);
    const prewarmedSession = await this.consumePrewarmedMobileSession(prewarmKey, request);

    if (prewarmedSession) {
      return prewarmedSession;
    }

    const session = await this.createMobileSessionForRequest(request);
    void this.ensurePrewarmedMobileSession(
      prewarmKey,
      this.buildDefaultMobileSessionPrewarmRequest(request),
    );
    return session;
  }

  async prewarmMobileSessionForActor(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<CopartSessionPrewarmResult> {
    const request = await this.resolveMobileSessionRequest(dto, actor);
    const prewarmKey = this.buildMobileSessionPrewarmKey(request.account.id, actor.id);
    const existingEntry = this.ensurePrewarmedMobileSession(prewarmKey, request);

    if (existingEntry) {
      return { status: existingEntry.session ? 'ready' : 'warming' };
    }

    return { status: 'warming' };
  }

  async prepareLiveAuctionCookiesForActor(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<{ cookieExpiresAt: string; cookieCount: number }> {
    const request = await this.resolveMobileSessionRequest(dto, actor);
    const dashboardUrl = `${this.configService.copartDashboardUrl}?auctionDetails=23-CC`;
    const session = await this.createAuthenticatedSession(request.account, {
      requireBrowserless: true,
      targetUrl: dashboardUrl,
      linkedByUser: { id: actor.id, email: actor.email },
    });

    try {
      await this.safeGotoWithAuctionDashboardFallback(session.page, dashboardUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await this.safeGotoWithAuctionDashboardFallback(
        session.page,
        'https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2',
        { waitUntil: 'domcontentloaded', timeout: 60000 },
      );
      await randomDelay(2000, 3500);
      const g2Cookies = await session.page
        .cookies('https://g2auction.copart.com/')
        .catch(() => [] as CookieParam[]);

      const dashboardCookies = await session.page.cookies(this.configService.copartDashboardUrl);
      const cookies = Array.from(
        new Map(
          [...dashboardCookies, ...g2Cookies].map((cookie) => [
            `${cookie.domain}:${cookie.path}:${cookie.name}`,
            cookie,
          ]),
        ).values(),
      );
      const cookieExpiresAt =
        session.cookieExpiresAt ?? new Date(Date.now() + SESSION_TTL_MS).toISOString();

      await this.auctionAccountsService.saveSessionState(request.account.id, {
        savedAt: new Date().toISOString(),
        expiresAt: cookieExpiresAt,
        cookies: cookies.map((cookie) => this.formatCookieForExtensionSchema(cookie)),
        copartEmail: request.account.email,
        linkedByUserId: actor.id,
        linkedByUserEmail: actor.email,
        linkedAt: new Date().toISOString(),
      });

      this.logger.log(
        `Prepared Copart live auction cookies for account ${request.account.id}: dashboardCookieCount=${dashboardCookies.length}, g2CookieCount=${g2Cookies.length}`,
      );
      this.logger.debug(
        `Prepared Copart live auction cookie names: ${cookies.map((cookie) => `${cookie.domain}:${cookie.name}`).join(', ')}`,
      );

      return { cookieExpiresAt, cookieCount: cookies.length };
    } finally {
      await session.browser.close().catch(() => undefined);
    }
  }

  async getBrowserlessViewerSessionForActor(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<CopartBrowserlessViewerSessionResult> {
    const request = await this.resolveBrowserlessViewerRequest(dto, actor);
    const prewarmKey = this.buildBrowserlessViewerPrewarmKey(request.account.id, actor.id);
    this.activateContinuousBrowserlessViewerSessionLease(
      prewarmKey,
      this.buildDefaultBrowserlessViewerKeepWarmRequest(request),
    );
    const prewarmedSession = await this.consumePrewarmedBrowserlessViewerSession(
      prewarmKey,
      request,
    );

    if (prewarmedSession) {
      return prewarmedSession;
    }

    const session = await this.createBrowserlessViewerSessionForRequest(request);
    void this.ensureContinuousBrowserlessViewerSession(prewarmKey);
    return session;
  }

  async prewarmBrowserlessViewerSessionForActor(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<CopartSessionPrewarmResult> {
    const request = await this.resolveBrowserlessViewerRequest(dto, actor);
    const prewarmKey = this.buildBrowserlessViewerPrewarmKey(request.account.id, actor.id);
    this.activateContinuousBrowserlessViewerSessionLease(prewarmKey, request);
    const existingEntry = this.ensurePrewarmedBrowserlessViewerSession(prewarmKey, request);

    if (existingEntry) {
      return { status: existingEntry.session ? 'ready' : 'warming' };
    }

    return { status: 'warming' };
  }

  async getBrowserlessDiagnostics(): Promise<BrowserlessDiagnosticsResult> {
    const browserlessUrl = this.configService.browserlessUrl ?? null;

    if (!browserlessUrl) {
      return {
        browserlessUrl: null,
        browserlessOrigin: null,
        tokenSource: 'missing',
        tokenConfigured: false,
        tokenPreview: null,
        probe: {
          checkedAt: new Date().toISOString(),
          status: 'skipped',
          httpStatus: null,
          message: 'BROWSERLESS_URL is not configured for this runtime',
          endpoint: null,
        },
      };
    }

    const rawBrowserlessToken = process.env.BROWSERLESS_TOKEN;
    const rawTokenAlias = process.env.TOKEN;

    const tokenSource: BrowserlessTokenSource = rawBrowserlessToken
      ? 'BROWSERLESS_TOKEN'
      : rawTokenAlias
        ? 'TOKEN'
        : 'default-fallback';

    let token = '';
    try {
      token = this.configService.browserlessToken;
    } catch {
      token = '';
    }

    const tokenPreview = this.redactToken(token);

    let browserlessOrigin: string | null = null;
    let metadataEndpoint: string | null = null;

    try {
      const parsed = new URL(browserlessUrl);
      const probeUrl = new URL(`${parsed.protocol}//${parsed.host}`);
      probeUrl.protocol = probeUrl.protocol === 'wss:' ? 'https:' : 'http:';
      probeUrl.pathname = '/json/version';
      probeUrl.search = '';

      if (token) {
        probeUrl.searchParams.set('token', token);
      }

      browserlessOrigin = `${probeUrl.protocol}//${probeUrl.host}`;
      metadataEndpoint = `${probeUrl.protocol}//${probeUrl.host}/json/version`;

      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), 10000);
      const response = await fetch(probeUrl.toString(), {
        method: 'GET',
        signal: controller.signal,
      }).finally(() => clearTimeout(timeoutHandle));

      if (response.ok) {
        return {
          browserlessUrl,
          browserlessOrigin,
          tokenSource,
          tokenConfigured: Boolean(token),
          tokenPreview,
          probe: {
            checkedAt: new Date().toISOString(),
            status: 'ok',
            httpStatus: response.status,
            message: 'Browserless auth probe succeeded',
            endpoint: metadataEndpoint,
          },
        };
      }

      if (response.status === 401) {
        return {
          browserlessUrl,
          browserlessOrigin,
          tokenSource,
          tokenConfigured: Boolean(token),
          tokenPreview,
          probe: {
            checkedAt: new Date().toISOString(),
            status: 'auth_failed',
            httpStatus: response.status,
            message: 'Browserless rejected the token (401 Unauthorized)',
            endpoint: metadataEndpoint,
          },
        };
      }

      return {
        browserlessUrl,
        browserlessOrigin,
        tokenSource,
        tokenConfigured: Boolean(token),
        tokenPreview,
        probe: {
          checkedAt: new Date().toISOString(),
          status: 'unavailable',
          httpStatus: response.status,
          message: `Browserless probe returned HTTP ${response.status}`,
          endpoint: metadataEndpoint,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      return {
        browserlessUrl,
        browserlessOrigin,
        tokenSource,
        tokenConfigured: Boolean(token),
        tokenPreview,
        probe: {
          checkedAt: new Date().toISOString(),
          status: 'error',
          httpStatus: null,
          message: `Browserless probe failed: ${message}`,
          endpoint: metadataEndpoint,
        },
      };
    }
  }

  private redactToken(token: string): string | null {
    if (!token) {
      return null;
    }

    if (token.length <= 8) {
      return `${token.slice(0, 2)}...${token.slice(-2)}`;
    }

    return `${token.slice(0, 4)}...${token.slice(-4)}`;
  }

  private async resolveBrowserlessViewerRequest(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<ResolvedBrowserlessViewerRequest> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      dto.accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException(
        'Browserless live viewer is only available for Copart accounts today',
      );
    }

    if (!this.configService.browserlessUrl) {
      throw new InternalServerErrorException(
        'Browserless live viewer is not configured for this environment',
      );
    }

    const lotNumber = dto.lotNumber?.trim() || null;

    return {
      account,
      lotNumber,
      requestedTargetUrl: this.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber),
      vehicleId: dto.vehicleId ?? null,
      yardNumber: null,
      lane: null,
      linkedByUserId: actor.id,
      linkedByUserEmail: actor.email,
    };
  }

  private async resolveMobileSessionRequest(
    dto: GetCopartWebviewSessionDto,
    actor: AuthUser,
  ): Promise<ResolvedBrowserlessViewerRequest> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      dto.accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException(
        'Secure mobile WebView is only available for Copart accounts today',
      );
    }

    const lotNumber = dto.lotNumber?.trim() || null;

    return {
      account,
      lotNumber,
      requestedTargetUrl: this.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber),
      vehicleId: dto.vehicleId ?? null,
      yardNumber: dto.yardNumber?.trim() || null,
      lane: dto.lane?.trim() || null,
      linkedByUserId: actor.id,
      linkedByUserEmail: actor.email,
    };
  }

  private async createMobileSessionForRequest(
    request: ResolvedBrowserlessViewerRequest,
  ): Promise<CopartMobileSessionResult> {
    const session = await this.createAuthenticatedSession(request.account, {
      linkedByUser: {
        id: request.linkedByUserId,
        email: request.linkedByUserEmail,
      },
    });

    try {
      let effectiveRequestedTargetUrl = request.requestedTargetUrl;

      if (
        this.normalizeUrlForComparison(session.page.url()) !==
        this.normalizeUrlForComparison(request.requestedTargetUrl)
      ) {
        effectiveRequestedTargetUrl = await this.safeGotoWithAuctionDashboardFallback(
          session.page,
          request.requestedTargetUrl,
          {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          },
          request.yardNumber,
          request.lane,
        );
      }

      const targetUrl = await this.resolvePreferredCopartAuctionUrl(
        session.page,
        effectiveRequestedTargetUrl,
      );
      const upstreamReferer = this.resolveCopartWebviewUpstreamReferer(
        effectiveRequestedTargetUrl,
        targetUrl,
      );

      const cookies = this.normalizeCopartCookies(
        await session.page.cookies(targetUrl, this.configService.copartDashboardUrl),
      );
      const cookieHeader = this.buildCookieHeader(cookies);

      if (!cookieHeader) {
        throw new InternalServerErrorException(
          'Authenticated Copart session is missing cookie state for the mobile auction view',
        );
      }

      const proxySessionId = this.copartLiveProxyService.createSession({
        accountId: request.account.id,
        targetUrl,
        upstreamReferer,
        cookieHeader,
        cookieExpiresAt: session.cookieExpiresAt,
      });

      this.logger.log(
        `Created Copart mobile session: account=${request.account.id}, lot=${request.lotNumber ?? 'n/a'}, target=${targetUrl}, proxySessionId=${proxySessionId}, loginMode=${session.usedCachedSession ? 'cached' : 'fresh'}, cookieCount=${cookies.length}`,
      );

      return {
        accountId: request.account.id,
        dealerId: request.account.dealerId,
        platform: 'copart',
        targetUrl,
        upstreamReferer,
        proxySessionId,
        lotNumber: request.lotNumber,
        vehicleId: request.vehicleId,
        loginMode: session.usedCachedSession ? 'cached' : 'fresh',
        cookieExpiresAt: session.cookieExpiresAt,
        cookieHeader,
        yardNumber: request.yardNumber,
        lane: request.lane,
        cookies: cookies.map((cookie: CookieParam) => this.formatCookieForExtensionSchema(cookie)),
      };
    } finally {
      await session.browser.close();
    }
  }

  private async createBrowserlessViewerSessionForRequest(
    request: ResolvedBrowserlessViewerRequest,
  ): Promise<CopartBrowserlessViewerSessionResult> {
    const session = await this.createAuthenticatedSession(request.account, {
      requireBrowserless: true,
      targetUrl: request.requestedTargetUrl,
      linkedByUser: {
        id: request.linkedByUserId,
        email: request.linkedByUserEmail,
      },
    });
    let viewerSession: BrowserlessViewerSessionResult | null = null;

    try {
      let effectiveRequestedTargetUrl = request.requestedTargetUrl;

      if (
        this.normalizeUrlForComparison(session.page.url()) !==
        this.normalizeUrlForComparison(request.requestedTargetUrl)
      ) {
        effectiveRequestedTargetUrl = await this.safeGotoWithAuctionDashboardFallback(
          session.page,
          request.requestedTargetUrl,
          {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          },
          request.yardNumber,
          request.lane,
        );
      }

      const targetUrl = await this.resolvePreferredCopartAuctionUrl(
        session.page,
        effectiveRequestedTargetUrl,
      );

      if (targetUrl !== session.page.url()) {
        await this.safeGoto(session.page, targetUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      }

      viewerSession = await this.copartLiveBrowserlessViewerService.createSession({
        accountId: request.account.id,
        browser: session.browser,
        page: session.page,
        cookieExpiresAt: session.cookieExpiresAt,
      });

      return {
        accountId: request.account.id,
        dealerId: request.account.dealerId,
        platform: 'copart',
        targetUrl,
        lotNumber: request.lotNumber,
        vehicleId: request.vehicleId,
        loginMode: session.usedCachedSession ? 'cached' : 'fresh',
        cookieExpiresAt: session.cookieExpiresAt,
        viewerSessionId: viewerSession.viewerSessionId,
        viewerDevtoolsPath: viewerSession.viewerDevtoolsPath,
        viewerWebSocketPath: viewerSession.viewerWebSocketPath,
        viewerFramePath: viewerSession.viewerFramePath,
        viewerInteractionPath: viewerSession.viewerInteractionPath,
        viewerStatusPath: viewerSession.viewerStatusPath,
        viewerDebuggerVersion: viewerSession.viewerDebuggerVersion,
      };
    } catch (error) {
      if (!viewerSession) {
        await session.browser.close().catch(() => undefined);
      }

      throw error;
    }
  }

  private buildBrowserlessViewerPrewarmKey(accountId: string, actorId: string) {
    return `${actorId}:${accountId}`;
  }

  private buildMobileSessionPrewarmKey(accountId: string, actorId: string) {
    return `mobile:${actorId}:${accountId}`;
  }

  private buildDefaultMobileSessionPrewarmRequest(
    request: ResolvedBrowserlessViewerRequest,
  ): ResolvedBrowserlessViewerRequest {
    return {
      account: request.account,
      lotNumber: null,
      requestedTargetUrl: this.resolveCopartWebviewTargetUrl(),
      vehicleId: null,
      yardNumber: null,
      lane: null,
      linkedByUserId: request.linkedByUserId,
      linkedByUserEmail: request.linkedByUserEmail,
    };
  }

  private async consumePrewarmedMobileSession(
    key: string,
    request: ResolvedBrowserlessViewerRequest,
  ): Promise<CopartMobileSessionResult | null> {
    const entry = this.getPrewarmedMobileSession(key);

    if (!entry) {
      return null;
    }

    entry.claimed = true;
    this.prewarmedMobileSessions.delete(key);

    try {
      const session = await entry.promise;

      if (!this.copartLiveProxyService.hasActiveSession(session.proxySessionId)) {
        return null;
      }

      return await this.preparePrewarmedMobileSessionForRequest(session, request);
    } catch {
      return null;
    } finally {
      void this.ensurePrewarmedMobileSession(
        key,
        this.buildDefaultMobileSessionPrewarmRequest(request),
      );
    }
  }

  private getPrewarmedMobileSession(key: string) {
    this.cleanupPrewarmedMobileSessions();
    return this.prewarmedMobileSessions.get(key) ?? null;
  }

  private ensurePrewarmedMobileSession(key: string, request: ResolvedBrowserlessViewerRequest) {
    const existingEntry = this.getPrewarmedMobileSession(key);

    if (existingEntry) {
      return existingEntry;
    }

    const entry: PrewarmedMobileSessionEntry = {
      key,
      promise: Promise.resolve({} as CopartMobileSessionResult),
      session: null,
      expiresAtMs: Date.now() + BROWSERLESS_PREWARM_TTL_MS,
      claimed: false,
    };

    entry.promise = this.createMobileSessionForRequest(request)
      .then(async (session) => {
        const activeEntry = this.prewarmedMobileSessions.get(key);

        if (activeEntry === entry) {
          entry.session = session;
          entry.expiresAtMs = this.resolveBrowserlessViewerPrewarmExpiry(session.cookieExpiresAt);
          return session;
        }

        if (!entry.claimed) {
          await this.copartLiveProxyService
            .disposeSession(session.proxySessionId)
            .catch(() => undefined);
        }

        return session;
      })
      .catch((error) => {
        const activeEntry = this.prewarmedMobileSessions.get(key);

        if (activeEntry === entry) {
          this.prewarmedMobileSessions.delete(key);
        }

        this.logger.warn(
          `Failed to prewarm mobile Copart session for account ${request.account.id}: ${error instanceof Error ? error.message : error}`,
        );
        throw error;
      });

    this.prewarmedMobileSessions.set(key, entry);
    void entry.promise.catch(() => undefined);

    return entry;
  }

  private async preparePrewarmedMobileSessionForRequest(
    session: CopartMobileSessionResult,
    request: ResolvedBrowserlessViewerRequest,
  ) {
    const targetUrl = request.requestedTargetUrl;
    const upstreamReferer = this.resolveCopartWebviewUpstreamReferer(targetUrl, targetUrl);

    if (
      this.normalizeUrlForComparison(session.targetUrl) ===
      this.normalizeUrlForComparison(targetUrl)
    ) {
      return {
        ...session,
        targetUrl,
        upstreamReferer,
        lotNumber: request.lotNumber,
        vehicleId: request.vehicleId,
        yardNumber: request.yardNumber,
        lane: request.lane,
      };
    }

    const proxySessionId = this.copartLiveProxyService.createSession({
      accountId: request.account.id,
      targetUrl,
      upstreamReferer,
      cookieHeader: session.cookieHeader,
      cookieExpiresAt: session.cookieExpiresAt,
    });

    await this.copartLiveProxyService.disposeSession(session.proxySessionId).catch(() => undefined);

    return {
      ...session,
      targetUrl,
      upstreamReferer,
      proxySessionId,
      lotNumber: request.lotNumber,
      vehicleId: request.vehicleId,
      yardNumber: request.yardNumber,
      lane: request.lane,
    };
  }

  private cleanupPrewarmedMobileSessions() {
    const now = Date.now();

    for (const [key, entry] of this.prewarmedMobileSessions.entries()) {
      if (entry.expiresAtMs > now) {
        continue;
      }

      this.prewarmedMobileSessions.delete(key);

      if (!entry.claimed && entry.session) {
        void this.copartLiveProxyService
          .disposeSession(entry.session.proxySessionId)
          .catch(() => undefined);
      }
    }
  }

  private buildDefaultBrowserlessViewerKeepWarmRequest(
    request: ResolvedBrowserlessViewerRequest,
  ): ResolvedBrowserlessViewerRequest {
    return {
      account: request.account,
      lotNumber: null,
      requestedTargetUrl: this.resolveCopartWebviewTargetUrl(),
      vehicleId: null,
      yardNumber: null,
      lane: null,
      linkedByUserId: request.linkedByUserId,
      linkedByUserEmail: request.linkedByUserEmail,
    };
  }

  private async consumePrewarmedBrowserlessViewerSession(
    key: string,
    request: ResolvedBrowserlessViewerRequest,
  ): Promise<CopartBrowserlessViewerSessionResult | null> {
    const entry = this.getPrewarmedBrowserlessViewerSession(key);

    if (!entry) {
      return null;
    }

    entry.claimed = true;
    this.prewarmedBrowserlessViewerSessions.delete(key);

    try {
      const session = await entry.promise;

      if (!this.copartLiveBrowserlessViewerService.hasActiveSession(session.viewerSessionId)) {
        return null;
      }

      return this.preparePrewarmedBrowserlessViewerSessionForRequest(session, request);
    } catch {
      return null;
    } finally {
      void this.ensureContinuousBrowserlessViewerSession(key);
    }
  }

  private getPrewarmedBrowserlessViewerSession(key: string) {
    this.cleanupContinuousBrowserlessViewerSessionLeases();
    this.cleanupPrewarmedBrowserlessViewerSessions();
    return this.prewarmedBrowserlessViewerSessions.get(key) ?? null;
  }

  private ensurePrewarmedBrowserlessViewerSession(
    key: string,
    request: ResolvedBrowserlessViewerRequest,
  ) {
    const existingEntry = this.getPrewarmedBrowserlessViewerSession(key);

    if (existingEntry) {
      return existingEntry;
    }

    const entry: PrewarmedBrowserlessViewerSessionEntry = {
      key,
      promise: Promise.resolve({} as CopartBrowserlessViewerSessionResult),
      session: null,
      expiresAtMs: Date.now() + BROWSERLESS_PREWARM_TTL_MS,
      claimed: false,
    };

    entry.promise = this.createBrowserlessViewerSessionForRequest(request)
      .then(async (session) => {
        const activeEntry = this.prewarmedBrowserlessViewerSessions.get(key);

        if (activeEntry === entry) {
          entry.session = session;
          entry.expiresAtMs = this.resolveBrowserlessViewerPrewarmExpiry(session.cookieExpiresAt);
          this.scheduleContinuousBrowserlessViewerRefresh(key, entry.expiresAtMs);
          return session;
        }

        if (!entry.claimed) {
          await this.copartLiveBrowserlessViewerService
            .disposeSession(session.viewerSessionId)
            .catch(() => undefined);
        }

        return session;
      })
      .catch((error) => {
        const activeEntry = this.prewarmedBrowserlessViewerSessions.get(key);

        if (activeEntry === entry) {
          this.prewarmedBrowserlessViewerSessions.delete(key);
        }

        this.logger.warn(
          `Failed to prewarm Browserless viewer session for account ${request.account.id}: ${error instanceof Error ? error.message : error}`,
        );
        throw error;
      });

    this.prewarmedBrowserlessViewerSessions.set(key, entry);
    void entry.promise.catch(() => undefined);

    return entry;
  }

  private cleanupPrewarmedBrowserlessViewerSessions() {
    const now = Date.now();

    for (const [key, entry] of this.prewarmedBrowserlessViewerSessions.entries()) {
      if (entry.expiresAtMs > now) {
        continue;
      }

      this.prewarmedBrowserlessViewerSessions.delete(key);
      this.clearContinuousBrowserlessViewerRefreshTimer(key);

      if (!entry.claimed && entry.session) {
        void this.copartLiveBrowserlessViewerService
          .disposeSession(entry.session.viewerSessionId)
          .catch(() => undefined);
      }
    }
  }

  private async preparePrewarmedBrowserlessViewerSessionForRequest(
    session: CopartBrowserlessViewerSessionResult,
    request: ResolvedBrowserlessViewerRequest,
  ) {
    let effectiveTargetUrl = request.requestedTargetUrl;

    if (
      this.normalizeUrlForComparison(session.targetUrl) !==
      this.normalizeUrlForComparison(request.requestedTargetUrl)
    ) {
      try {
        await this.copartLiveBrowserlessViewerService.navigateSession(
          session.viewerSessionId,
          request.requestedTargetUrl,
        );
      } catch (error) {
        const fallbackUrl = this.resolveCopartAuctionDashboardFallbackUrl(
          request.requestedTargetUrl,
          request.yardNumber,
          request.lane,
        );

        if (!fallbackUrl) {
          throw error;
        }

        this.logger.warn(
          `Browserless navigation to ${request.requestedTargetUrl} failed: ${error instanceof Error ? error.message : error}. Retrying with ${fallbackUrl}.`,
        );

        await this.copartLiveBrowserlessViewerService.navigateSession(
          session.viewerSessionId,
          fallbackUrl,
        );
        effectiveTargetUrl = fallbackUrl;
      }
    }

    return {
      ...session,
      targetUrl: effectiveTargetUrl,
      lotNumber: request.lotNumber,
      vehicleId: request.vehicleId,
    };
  }

  private activateContinuousBrowserlessViewerSessionLease(
    key: string,
    request: ResolvedBrowserlessViewerRequest,
  ) {
    this.cleanupContinuousBrowserlessViewerSessionLeases();
    this.continuousBrowserlessViewerSessionLeases.set(key, {
      key,
      request,
      leaseExpiresAtMs: Date.now() + BROWSERLESS_KEEPWARM_LEASE_TTL_MS,
    });
  }

  private getContinuousBrowserlessViewerSessionLease(key: string) {
    this.cleanupContinuousBrowserlessViewerSessionLeases();
    return this.continuousBrowserlessViewerSessionLeases.get(key) ?? null;
  }

  private async ensureContinuousBrowserlessViewerSession(key: string) {
    const lease = this.getContinuousBrowserlessViewerSessionLease(key);

    if (!lease) {
      return;
    }

    this.ensurePrewarmedBrowserlessViewerSession(key, lease.request);
  }

  private scheduleContinuousBrowserlessViewerRefresh(key: string, expiresAtMs: number) {
    const lease = this.getContinuousBrowserlessViewerSessionLease(key);

    if (!lease) {
      this.clearContinuousBrowserlessViewerRefreshTimer(key);
      return;
    }

    this.clearContinuousBrowserlessViewerRefreshTimer(key);

    const delayMs = Math.max(
      5_000,
      expiresAtMs - Date.now() - BROWSERLESS_KEEPWARM_REFRESH_BUFFER_MS,
    );
    const timer = setTimeout(() => {
      this.continuousBrowserlessViewerRefreshTimers.delete(key);
      void this.refreshContinuousBrowserlessViewerSession(key);
    }, delayMs);

    timer.unref?.();
    this.continuousBrowserlessViewerRefreshTimers.set(key, timer);
  }

  private clearContinuousBrowserlessViewerRefreshTimer(key: string) {
    const timer = this.continuousBrowserlessViewerRefreshTimers.get(key);

    if (!timer) {
      return;
    }

    clearTimeout(timer);
    this.continuousBrowserlessViewerRefreshTimers.delete(key);
  }

  private async refreshContinuousBrowserlessViewerSession(key: string) {
    if (this.continuouslyRefreshingBrowserlessViewerSessions.has(key)) {
      return;
    }

    const lease = this.getContinuousBrowserlessViewerSessionLease(key);

    if (!lease) {
      return;
    }

    const currentEntry = this.prewarmedBrowserlessViewerSessions.get(key) ?? null;

    if (!currentEntry || currentEntry.claimed) {
      this.ensurePrewarmedBrowserlessViewerSession(key, lease.request);
      return;
    }

    this.continuouslyRefreshingBrowserlessViewerSessions.add(key);

    try {
      const nextSession = await this.createBrowserlessViewerSessionForRequest(lease.request);
      const activeLease = this.getContinuousBrowserlessViewerSessionLease(key);
      const activeEntry = this.prewarmedBrowserlessViewerSessions.get(key) ?? null;

      if (!activeLease || activeEntry !== currentEntry || currentEntry.claimed) {
        await this.copartLiveBrowserlessViewerService
          .disposeSession(nextSession.viewerSessionId)
          .catch(() => undefined);
        return;
      }

      const nextEntry: PrewarmedBrowserlessViewerSessionEntry = {
        key,
        promise: Promise.resolve(nextSession),
        session: nextSession,
        expiresAtMs: this.resolveBrowserlessViewerPrewarmExpiry(nextSession.cookieExpiresAt),
        claimed: false,
      };

      this.prewarmedBrowserlessViewerSessions.set(key, nextEntry);
      this.scheduleContinuousBrowserlessViewerRefresh(key, nextEntry.expiresAtMs);

      if (!currentEntry.claimed) {
        await this.disposePrewarmedBrowserlessViewerSession(currentEntry);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to refresh Browserless keep-warm session for ${key}: ${error instanceof Error ? error.message : error}`,
      );

      if (currentEntry?.session) {
        this.scheduleContinuousBrowserlessViewerRefresh(key, currentEntry.expiresAtMs);
      }
    } finally {
      this.continuouslyRefreshingBrowserlessViewerSessions.delete(key);
    }
  }

  private async disposePrewarmedBrowserlessViewerSession(
    entry: PrewarmedBrowserlessViewerSessionEntry,
  ) {
    try {
      const session = entry.session ?? (await entry.promise);

      if (!entry.claimed) {
        await this.copartLiveBrowserlessViewerService
          .disposeSession(session.viewerSessionId)
          .catch(() => undefined);
      }
    } catch {
      // ignore rejected warm session cleanup
    }
  }

  private cleanupContinuousBrowserlessViewerSessionLeases() {
    const now = Date.now();

    for (const [key, lease] of this.continuousBrowserlessViewerSessionLeases.entries()) {
      if (lease.leaseExpiresAtMs > now) {
        continue;
      }

      this.continuousBrowserlessViewerSessionLeases.delete(key);
      this.clearContinuousBrowserlessViewerRefreshTimer(key);

      const prewarmedEntry = this.prewarmedBrowserlessViewerSessions.get(key);

      if (!prewarmedEntry) {
        continue;
      }

      this.prewarmedBrowserlessViewerSessions.delete(key);

      if (!prewarmedEntry.claimed) {
        void this.disposePrewarmedBrowserlessViewerSession(prewarmedEntry);
      }
    }
  }

  private resolveBrowserlessViewerPrewarmExpiry(cookieExpiresAt: string | null) {
    const fallback = Date.now() + BROWSERLESS_PREWARM_TTL_MS;

    if (!cookieExpiresAt) {
      return fallback;
    }

    const parsed = new Date(cookieExpiresAt).getTime();

    if (!Number.isFinite(parsed)) {
      return fallback;
    }

    return Math.max(Date.now() + 30_000, Math.min(parsed, fallback));
  }

  async validateMobileBidForActor(
    dto: ValidateCopartWebviewBidDto,
    actor: AuthUser,
  ): Promise<CopartMobileBidValidationResult> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      dto.accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException(
        'Secure mobile WebView bid validation is only available for Copart accounts today',
      );
    }

    const lotNumber = dto.lotNumber.trim();
    const targetUrl = this.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber);
    const amount = Number(dto.amount);
    const isJoinValidation = amount <= 0;
    const vehicle = await this.findTrackedVehicleForBid(
      account.dealerId,
      account.id,
      dto.vehicleId,
      lotNumber,
    );

    let allowed = true;
    let message = isJoinValidation
      ? 'Live auction join approved for Copart handoff.'
      : 'Bid approved for Copart handoff.';
    let maxAllowedAmount: number | null = null;
    let remainingDailyBids: number | null = null;
    let brokerId: string | null = null;
    let customerId: string | null = null;

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker || broker.dealerId !== account.dealerId) {
        throw new ForbiddenException('Broker profile not found for this Copart workspace');
      }

      brokerId = broker.id;
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: {
          id: true,
          dealerId: true,
          policy: {
            select: {
              maxBidAmount: true,
              maxDailyBids: true,
              allowLiveBidding: true,
            },
          },
        },
      });

      if (!customer || customer.dealerId !== account.dealerId) {
        throw new ForbiddenException('Customer profile not found for this Copart workspace');
      }

      customerId = customer.id;
      maxAllowedAmount =
        customer.policy?.maxBidAmount != null ? Number(customer.policy.maxBidAmount) : null;

      if (customer.policy && !customer.policy.allowLiveBidding) {
        allowed = false;
        message = 'Live bidding is disabled for this customer policy.';
      } else if (!isJoinValidation && maxAllowedAmount != null && amount > maxAllowedAmount) {
        allowed = false;
        message = `Bid exceeds the configured customer limit of $${maxAllowedAmount.toLocaleString('en-US')}.`;
      } else if (!isJoinValidation && customer.policy?.maxDailyBids != null) {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);

        const todaysBidCount = await this.prisma.activityEvent.count({
          where: {
            dealerId: account.dealerId,
            customerId: customer.id,
            type: { in: ['bid_requested', 'bid_submitted'] },
            createdAt: { gte: startOfDay },
          },
        });

        remainingDailyBids = Math.max(customer.policy.maxDailyBids - todaysBidCount, 0);

        if (todaysBidCount >= customer.policy.maxDailyBids) {
          allowed = false;
          message = 'Daily live bidding limit reached for this customer.';
        }
      }
    }

    if (!isJoinValidation) {
      await this.activityService.record({
        dealerId: account.dealerId,
        actorUserId: actor.id,
        brokerId,
        customerId,
        auctionAccountId: account.id,
        vehicleId: vehicle?.id,
        type: actor.role === Role.CUSTOMER ? 'bid_requested' : 'bid_submitted',
        title: allowed ? 'Secure WebView bid approved' : 'Secure WebView bid blocked',
        body: `${allowed ? 'Allowed' : 'Blocked'} $${amount.toLocaleString('en-US')} for lot ${lotNumber} from the mobile secure auction view.`,
        metadata: {
          channel: 'mobile',
          source: 'secure_webview',
          allowed,
          targetUrl,
          lotNumber,
          amount,
          vehicleId: vehicle?.id ?? dto.vehicleId ?? null,
          maxAllowedAmount,
          remainingDailyBids,
          reason: message,
        },
      });
    }

    return {
      accountId: account.id,
      vehicleId: vehicle?.id ?? dto.vehicleId ?? null,
      lotNumber,
      amount,
      allowed,
      message,
      maxAllowedAmount,
      remainingDailyBids,
    };
  }

  async finalizeMobileBidForActor(
    dto: FinalizeCopartWebviewBidDto,
    actor: AuthUser,
  ): Promise<CopartBidExecutionResult> {
    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      dto.accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException(
        'Secure mobile WebView bid reconciliation is only available for Copart accounts today',
      );
    }

    const lotNumber = dto.lotNumber.trim();
    const targetUrl = this.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber);
    const vehicle = await this.findTrackedVehicleForBid(
      account.dealerId,
      account.id,
      dto.vehicleId,
      lotNumber,
    );

    if (!vehicle) {
      throw new BadRequestException(
        'This Copart lot is not linked to a tracked vehicle yet. Refresh the live lane before recording a bid from the secure auction view.',
      );
    }

    const actorBroker =
      actor.role === Role.BROKER
        ? await this.prisma.broker.findUnique({
            where: { userId: actor.id },
            select: { id: true, dealerId: true },
          })
        : null;

    if (actor.role === Role.BROKER && (!actorBroker || actorBroker.dealerId !== account.dealerId)) {
      throw new ForbiddenException('Broker profile not found for this Copart workspace');
    }

    const startedAt = new Date();
    const session = await this.createAuthenticatedSession(account, {
      linkedByUser: { id: actor.id, email: actor.email },
    });
    const diagnostics: CopartBidDiagnosticEntry[] = [];
    const pushDiagnostic = (
      step: string,
      status: CopartBidDiagnosticEntry['status'],
      message: string,
    ) => {
      diagnostics.push({
        step,
        status,
        message,
        at: new Date().toISOString(),
      });
    };

    try {
      pushDiagnostic(
        'session',
        'success',
        session.usedCachedSession
          ? 'Reused cached Copart session for secure WebView reconciliation.'
          : 'Started fresh Copart session for secure WebView reconciliation.',
      );
      pushDiagnostic(
        'callback',
        'success',
        `Secure WebView reported a successful bid signal for lot ${lotNumber}.`,
      );
      await this.safeGoto(session.page, targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await randomDelay(1200, 2000);

      const snapshot = await this.collectAndPersistAccountSnapshot(account, session.page, {
        startedAt,
        usedCachedSession: session.usedCachedSession,
        cookieExpiresAt: session.cookieExpiresAt,
        syncVehiclesAndBids: false,
        linkedByUserId: actor.id,
        linkedByUserEmail: actor.email,
      });

      const myBidsLane = snapshot.enrichedPageSnapshots.find((entry) => entry.key === 'my-bids');
      const matchingRow = myBidsLane?.rows.find((row) => {
        const normalizedLotNumber =
          typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;
        return normalizedLotNumber === lotNumber;
      });

      const liveCurrentBid =
        typeof matchingRow?.normalized?.currentBid === 'number'
          ? matchingRow.normalized.currentBid
          : null;
      const liveMaxBid =
        typeof matchingRow?.normalized?.myMaxBid === 'number'
          ? matchingRow.normalized.myMaxBid
          : null;
      const liveBidStatus =
        typeof matchingRow?.normalized?.bidStatus === 'string'
          ? matchingRow.normalized.bidStatus
          : null;
      const confirmedStatus =
        liveBidStatus && Object.values(BidStatus).includes(liveBidStatus as BidStatus)
          ? (liveBidStatus as BidStatus)
          : BidStatus.submitted;

      pushDiagnostic(
        'snapshot',
        matchingRow ? 'success' : 'info',
        matchingRow
          ? `Copart reflected the lot in My Bids${liveMaxBid ? ` with tracked max bid $${liveMaxBid.toLocaleString()}` : ''}.`
          : 'Copart signaled success in the live page, but My Bids had not reflected the lot yet during reconciliation.',
      );

      const { bidId, created } = await this.createOrReuseTrackedLocalBid({
        accountId: account.id,
        vehicleId: vehicle.id,
        brokerId: actorBroker?.id ?? vehicle.brokerId,
        customerId: vehicle.customerId,
        lotNumber,
        amount: dto.amount,
        status: confirmedStatus,
        enteredByUserId: actor.id,
      });
      pushDiagnostic(
        'local-sync',
        created ? 'success' : 'info',
        created
          ? `Recorded secure WebView bid locally for vehicle ${vehicle.id}.`
          : `Reused the recent secure WebView bid record for vehicle ${vehicle.id}.`,
      );

      const message = matchingRow
        ? liveMaxBid
          ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
          : 'Copart accepted the bid and the lot is now visible in My Bids.'
        : 'Copart confirmed the bid in the secure WebView. The workspace recorded it locally while My Bids catches up.';

      const bidAudit: CopartBidExecutionAudit = {
        lotNumber,
        vehicleId: vehicle.id,
        amount: dto.amount,
        accepted: true,
        message,
        checkedAt: snapshot.details.checkedAt,
        currentUrl: snapshot.details.currentUrl,
        liveBidStatus,
        liveCurrentBid,
        liveMaxBid,
        diagnostics,
      };
      await this.persistBidExecutionAudit(
        account,
        snapshot.details,
        bidAudit,
        startedAt,
        session.cookieExpiresAt,
      );

      return {
        accountId: account.id,
        vehicleId: vehicle.id,
        lotNumber,
        amount: dto.amount,
        remoteAccepted: true,
        message,
        usedCachedSession: session.usedCachedSession,
        checkedAt: snapshot.details.checkedAt,
        currentUrl: snapshot.details.currentUrl,
        cookieExpiresAt: session.cookieExpiresAt,
        liveBidStatus,
        liveCurrentBid,
        liveMaxBid,
        localBidId: bidId,
        diagnostics,
        details: snapshot.details,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown secure WebView bid reconciliation error';
      pushDiagnostic('failure', 'error', message);
      await this.safeCaptureScreenshot(
        session.page,
        `${ERROR_SCREENSHOT_PREFIX}-secure-webview-${Date.now()}.png`,
      );
      const details = this.auctionAccountsService.parseAuctionRunDetails(
        await this.prisma.auctionAccount
          .findUnique({
            where: { id: account.id },
            select: { lastRunDetails: true },
          })
          .then((entry) => entry?.lastRunDetails ?? null),
      ) ?? {
        platform: 'copart',
        authenticated: false,
        usedCachedSession: session.usedCachedSession,
        extractedData: message,
        currentUrl: session.page.url(),
        checkedAt: new Date().toISOString(),
        cookieExpiresAt: session.cookieExpiresAt,
        loginMode: session.usedCachedSession ? 'cached' : 'fresh',
      };
      const bidAudit: CopartBidExecutionAudit = {
        lotNumber,
        vehicleId: vehicle.id,
        amount: dto.amount,
        accepted: false,
        message,
        checkedAt: new Date().toISOString(),
        currentUrl: session.page.url(),
        liveBidStatus: null,
        liveCurrentBid: null,
        liveMaxBid: null,
        diagnostics,
      };
      await this.persistBidExecutionAudit(
        account,
        details,
        bidAudit,
        startedAt,
        session.cookieExpiresAt,
      );
      throw new InternalServerErrorException(message);
    } finally {
      await session.browser.close();
    }
  }

  async runForAccount(
    id: string,
    actor: AuthUser,
    options: {
      syncVehiclesAndBids?: boolean;
      includeHistoricalData?: boolean;
      loginOnly?: boolean;
    } = {},
  ): Promise<CopartRunResult> {
    const account = await this.auctionAccountsService.getAutomationAccount(id, actor);

    if (account.platform !== 'copart') {
      throw new BadRequestException('Copart automation is only available for Copart accounts');
    }

    const lockOwner = `${account.id}:${actor.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    const lockLease = await this.acquireSyncLock(account.id, lockOwner);

    if (!lockLease) {
      throw new ConflictException('Auction account sync already in progress');
    }

    const stopSyncLockHeartbeat = this.startSyncLockHeartbeat(account.id, lockLease);

    const maxRetries = 3;
    let lastError: Error | null = null;

    try {
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const startedAt = new Date();
        let session: AuthenticatedCopartSession | null = null;

        try {
          session = await this.createAuthenticatedSession(account, {
            linkedByUser: { id: actor.id, email: actor.email },
          });

          if (options.loginOnly) {
            const checkedAt = new Date().toISOString();
            const details: AuctionRunDetails = {
              platform: 'copart',
              authenticated: true,
              usedCachedSession: session.usedCachedSession,
              extractedData: 'Copart account linked. Session credentials stored.',
              currentUrl: session.page.url(),
              checkedAt,
              cookieExpiresAt: session.cookieExpiresAt,
              loginMode: session.usedCachedSession ? 'cached' : 'fresh',
              linkedByUserId: actor.id,
              linkedByUserEmail: actor.email,
            };

            await this.auctionAccountsService.updateRunMetadata(account.id, {
              lastRunStatus: 'success',
              lastExtractedValue: details.extractedData,
              lastRunDetails: details,
              lastSessionExpiresAt: session.cookieExpiresAt
                ? new Date(session.cookieExpiresAt)
                : null,
              lastRunAt: startedAt,
            });

            return {
              accountId: account.id,
              platform: 'copart',
              authenticated: true,
              usedCachedSession: session.usedCachedSession,
              extractedData: details.extractedData,
              checkedAt,
              currentUrl: details.currentUrl,
              cookieExpiresAt: session.cookieExpiresAt,
              lastRunStatus: 'success',
              details,
            };
          }

          const snapshot = await this.collectAndPersistAccountSnapshot(account, session.page, {
            startedAt,
            usedCachedSession: session.usedCachedSession,
            cookieExpiresAt: session.cookieExpiresAt,
            syncVehiclesAndBids: options.syncVehiclesAndBids ?? true,
            includeHistoricalData: options.includeHistoricalData ?? true,
            linkedByUserId: actor.id,
            linkedByUserEmail: actor.email,
          });

          return {
            accountId: account.id,
            platform: 'copart',
            authenticated: true,
            usedCachedSession: session.usedCachedSession,
            extractedData: snapshot.extractedData,
            checkedAt: snapshot.details.checkedAt,
            currentUrl: snapshot.details.currentUrl,
            cookieExpiresAt: session.cookieExpiresAt,
            lastRunStatus: 'success',
            details: snapshot.details,
          };
        } catch (error) {
          lastError = error instanceof Error ? error : new Error(String(error));

          if (session?.page) {
            await this.safeCaptureScreenshot(
              session.page,
              `${ERROR_SCREENSHOT_PREFIX}-${Date.now()}.png`,
            );
          }

          if (attempt < maxRetries) {
            const backoffMs = attempt * 10000;
            this.logger.warn(
              `runForAccount attempt ${attempt}/${maxRetries} failed for ${account.id}: ${lastError.message}. Retrying in ${backoffMs}ms…`,
            );

            if (session?.usedCachedSession) {
              await this.auctionAccountsService.clearSessionState(account.id);
            }

            await new Promise((resolve) => setTimeout(resolve, backoffMs));
          } else {
            const failureDetails: AuctionRunDetails = {
              platform: 'copart',
              authenticated: false,
              usedCachedSession: session?.usedCachedSession ?? false,
              extractedData: lastError.message,
              currentUrl: session?.page?.url?.() ?? 'unknown',
              checkedAt: new Date().toISOString(),
              cookieExpiresAt: session?.cookieExpiresAt ?? null,
              loginMode: session?.usedCachedSession ? 'cached' : 'fresh',
            };
            await this.auctionAccountsService.updateRunMetadata(account.id, {
              lastRunStatus: 'failed',
              lastExtractedValue: lastError.message,
              lastRunDetails: failureDetails,
              lastSessionExpiresAt: session?.cookieExpiresAt
                ? new Date(session.cookieExpiresAt)
                : null,
              lastRunAt: startedAt,
            });

            throw new InternalServerErrorException(lastError.message);
          }
        } finally {
          if (session?.browser) {
            try {
              await session.browser.close();
            } catch {
              /* ignore */
            }
          }
        }
      }
    } finally {
      stopSyncLockHeartbeat();
      await this.releaseSyncLock(account.id, lockLease.lockValue);
    }

    throw new InternalServerErrorException(lastError?.message ?? 'Unknown Copart automation error');
  }

  private syncLockKey(accountId: string): string {
    return `auction-sync-lock:${accountId}`;
  }

  private buildSyncLockValue(owner: string): string {
    return `${owner}|${Date.now()}`;
  }

  private parseSyncLockHeartbeatTimestamp(lockValue: string | null): number | null {
    if (!lockValue) {
      return null;
    }

    if (lockValue.includes('|')) {
      const [, rawTimestamp] = lockValue.split('|', 2);
      const parsed = Number.parseInt(rawTimestamp, 10);
      return Number.isFinite(parsed) ? parsed : null;
    }

    const parsedDate = Date.parse(lockValue);

    return Number.isNaN(parsedDate) ? null : parsedDate;
  }

  private isSyncLockStale(lockValue: string | null): boolean {
    const heartbeatTimestamp = this.parseSyncLockHeartbeatTimestamp(lockValue);

    if (!heartbeatTimestamp) {
      return false;
    }

    return Date.now() - heartbeatTimestamp > COPART_SYNC_LOCK_STALE_AFTER_MS;
  }

  private startSyncLockHeartbeat(accountId: string, lease: CopartSyncLockLease): () => void {
    if (!lease.lockValue) {
      return () => {
        return;
      };
    }

    let didLogHeartbeatFailure = false;
    const interval = setInterval(() => {
      void (async () => {
        const refreshedLockValue = await this.refreshSyncLock(
          accountId,
          lease.lockValue,
          lease.owner,
        );

        if (refreshedLockValue) {
          lease.lockValue = refreshedLockValue;
          didLogHeartbeatFailure = false;
          return;
        }

        if (!didLogHeartbeatFailure) {
          didLogHeartbeatFailure = true;
          this.logger.warn(
            `Sync lock heartbeat failed for ${accountId}; another worker may already own this lock`,
          );
        }
      })();
    }, COPART_SYNC_LOCK_HEARTBEAT_INTERVAL_MS);

    return () => clearInterval(interval);
  }

  private buildPublicCopartSearchUrl(query: string): string {
    return `https://www.copart.com/lotSearchResults?free=true&query=${encodeURIComponent(query)}`;
  }

  private async tryAcquireSyncLock(accountId: string, lockValue: string): Promise<boolean> {
    const result = await this.redisCache
      .getClient()
      .set(this.syncLockKey(accountId), lockValue, 'EX', COPART_SYNC_LOCK_TTL_SECONDS, 'NX');

    return result === 'OK';
  }

  private async compareAndDeleteSyncLock(
    accountId: string,
    expectedLockValue: string,
  ): Promise<boolean> {
    const result = await this.redisCache
      .getClient()
      .eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
        1,
        this.syncLockKey(accountId),
        expectedLockValue,
      );

    return result === 1;
  }

  private async refreshSyncLock(
    accountId: string,
    expectedLockValue: string,
    owner: string,
  ): Promise<string | null> {
    if (!expectedLockValue) {
      return null;
    }

    const refreshedLockValue = this.buildSyncLockValue(owner);

    const result = await this.redisCache
      .getClient()
      .eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) else return nil end",
        1,
        this.syncLockKey(accountId),
        expectedLockValue,
        refreshedLockValue,
        String(COPART_SYNC_LOCK_TTL_SECONDS),
      );

    return result ? refreshedLockValue : null;
  }

  private async acquireSyncLock(
    accountId: string,
    owner: string,
  ): Promise<CopartSyncLockLease | null> {
    try {
      const initialLockValue = this.buildSyncLockValue(owner);

      if (await this.tryAcquireSyncLock(accountId, initialLockValue)) {
        return { owner, lockValue: initialLockValue };
      }

      const existingLockValue = await this.redisCache.get(this.syncLockKey(accountId));

      if (!existingLockValue || !this.isSyncLockStale(existingLockValue)) {
        return null;
      }

      const removedStaleLock = await this.compareAndDeleteSyncLock(accountId, existingLockValue);

      if (!removedStaleLock) {
        return null;
      }

      this.logger.warn(`Recovered stale sync lock for account ${accountId}`);

      const retryLockValue = this.buildSyncLockValue(owner);

      if (!(await this.tryAcquireSyncLock(accountId, retryLockValue))) {
        return null;
      }

      return { owner, lockValue: retryLockValue };
    } catch (error) {
      this.logger.warn(
        `Unable to acquire sync lock for ${accountId}: ${error instanceof Error ? error.message : error}`,
      );
      return { owner, lockValue: '' };
    }
  }

  private async releaseSyncLock(accountId: string, expectedLockValue: string): Promise<void> {
    if (!expectedLockValue) {
      return;
    }

    try {
      await this.compareAndDeleteSyncLock(accountId, expectedLockValue);
    } catch {
      return;
    }
  }

  async placeBidForActor(
    dto: PlaceCopartBidDto,
    actor: AuthUser,
  ): Promise<CopartBidExecutionResult> {
    if (actor.role !== Role.BROKER) {
      throw new ForbiddenException('Only broker users can place remote Copart bids from mobile');
    }

    const account = await this.auctionAccountsService.getAccessibleAutomationAccount(
      dto.accountId,
      actor,
    );

    if (account.platform !== 'copart') {
      throw new BadRequestException('Remote bidding is only available for Copart accounts');
    }

    const brokerProfile = await this.prisma.broker.findUnique({
      where: { userId: actor.id },
      select: { id: true, dealerId: true },
    });

    if (!brokerProfile) {
      throw new ForbiddenException('Broker profile not found');
    }

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: dto.vehicleId },
      select: {
        id: true,
        dealerId: true,
        customerId: true,
        lotNumber: true,
        sourceUrl: true,
      },
    });

    if (!vehicle) {
      throw new BadRequestException('Vehicle not found');
    }

    if (
      vehicle.dealerId !== brokerProfile.dealerId ||
      account.dealerId !== brokerProfile.dealerId
    ) {
      throw new ForbiddenException(
        'Broker, vehicle, and Copart account must belong to the same dealer',
      );
    }

    const startedAt = new Date();
    const session = await this.createAuthenticatedSession(account, {
      linkedByUser: { id: actor.id, email: actor.email },
    });
    const lotNumber = dto.lotNumber?.trim() || vehicle.lotNumber;
    const lotUrl = vehicle.sourceUrl?.trim() || this.buildCopartLotUrl(lotNumber);
    const diagnostics: CopartBidDiagnosticEntry[] = [];
    const pushDiagnostic = (
      step: string,
      status: CopartBidDiagnosticEntry['status'],
      message: string,
    ) => {
      diagnostics.push({
        step,
        status,
        message,
        at: new Date().toISOString(),
      });
    };

    try {
      pushDiagnostic(
        'session',
        'success',
        session.usedCachedSession
          ? 'Reused cached Copart session.'
          : 'Started fresh Copart session.',
      );
      pushDiagnostic('lot-open', 'info', `Opening lot ${lotNumber} on Copart.`);
      await this.openLotAndPrepareBidEntry(session.page, lotUrl, pushDiagnostic);
      pushDiagnostic(
        'bid-fill',
        'info',
        `Submitting upstream bid for $${dto.amount.toLocaleString()}.`,
      );
      await this.submitBidOnLotPage(session.page, dto.amount, pushDiagnostic);

      const snapshot = await this.collectAndPersistAccountSnapshot(account, session.page, {
        startedAt,
        usedCachedSession: session.usedCachedSession,
        cookieExpiresAt: session.cookieExpiresAt,
        syncVehiclesAndBids: false,
        linkedByUserId: actor.id,
        linkedByUserEmail: actor.email,
      });

      const myBidsLane = snapshot.enrichedPageSnapshots.find((entry) => entry.key === 'my-bids');
      const matchingRow = myBidsLane?.rows.find((row) => {
        const normalizedLotNumber =
          typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;
        return normalizedLotNumber === lotNumber;
      });

      const remoteAccepted = Boolean(matchingRow);
      const liveCurrentBid =
        typeof matchingRow?.normalized?.currentBid === 'number'
          ? matchingRow.normalized.currentBid
          : null;
      const liveMaxBid =
        typeof matchingRow?.normalized?.myMaxBid === 'number'
          ? matchingRow.normalized.myMaxBid
          : null;
      const liveBidStatus =
        typeof matchingRow?.normalized?.bidStatus === 'string'
          ? matchingRow.normalized.bidStatus
          : null;
      const confirmedStatus =
        liveBidStatus && Object.values(BidStatus).includes(liveBidStatus as BidStatus)
          ? (liveBidStatus as BidStatus)
          : BidStatus.submitted;
      pushDiagnostic(
        'snapshot',
        remoteAccepted ? 'success' : 'error',
        remoteAccepted
          ? `Copart reflected the lot in My Bids${liveMaxBid ? ` with max bid $${liveMaxBid.toLocaleString()}` : ''}.`
          : 'Copart did not reflect the lot in My Bids after submission.',
      );

      if (!remoteAccepted) {
        await this.persistBidExecutionAudit(
          account,
          snapshot.details,
          {
            lotNumber,
            vehicleId: vehicle.id,
            amount: dto.amount,
            accepted: false,
            message:
              'Copart did not show the lot in My Bids after submission. The upstream bid could not be confirmed.',
            checkedAt: snapshot.details.checkedAt,
            currentUrl: snapshot.details.currentUrl,
            liveBidStatus,
            liveCurrentBid,
            liveMaxBid,
            diagnostics,
          },
          startedAt,
          session.cookieExpiresAt,
        );
        throw new Error(
          'Copart did not show the lot in My Bids after submission. The upstream bid could not be confirmed.',
        );
      }

      const { bidId, created } = await this.createOrReuseTrackedLocalBid({
        accountId: account.id,
        vehicleId: vehicle.id,
        brokerId: brokerProfile.id,
        customerId: vehicle.customerId,
        lotNumber,
        amount: dto.amount,
        status: confirmedStatus,
        enteredByUserId: actor.id,
      });
      pushDiagnostic(
        'local-sync',
        created ? 'success' : 'info',
        created
          ? `Recorded successful bid locally for vehicle ${vehicle.id}.`
          : `Reused the recent live-lane bid record for vehicle ${vehicle.id}.`,
      );

      const bidAudit: CopartBidExecutionAudit = {
        lotNumber,
        vehicleId: vehicle.id,
        amount: dto.amount,
        accepted: true,
        message: liveMaxBid
          ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
          : 'Copart accepted the bid and the lot is now visible in My Bids.',
        checkedAt: snapshot.details.checkedAt,
        currentUrl: snapshot.details.currentUrl,
        liveBidStatus,
        liveCurrentBid,
        liveMaxBid,
        diagnostics,
      };
      await this.persistBidExecutionAudit(
        account,
        snapshot.details,
        bidAudit,
        startedAt,
        session.cookieExpiresAt,
      );

      return {
        accountId: account.id,
        vehicleId: vehicle.id,
        lotNumber,
        amount: dto.amount,
        remoteAccepted: true,
        message: liveMaxBid
          ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
          : 'Copart accepted the bid and the lot is now visible in My Bids.',
        usedCachedSession: session.usedCachedSession,
        checkedAt: snapshot.details.checkedAt,
        currentUrl: snapshot.details.currentUrl,
        cookieExpiresAt: session.cookieExpiresAt,
        liveBidStatus,
        liveCurrentBid,
        liveMaxBid,
        localBidId: bidId,
        diagnostics,
        details: snapshot.details,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Copart bid placement error';
      pushDiagnostic('failure', 'error', message);
      await this.safeCaptureScreenshot(
        session.page,
        `${ERROR_SCREENSHOT_PREFIX}-bid-${Date.now()}.png`,
      );
      const details = this.auctionAccountsService.parseAuctionRunDetails(
        await this.prisma.auctionAccount
          .findUnique({
            where: { id: account.id },
            select: { lastRunDetails: true },
          })
          .then((entry) => entry?.lastRunDetails ?? null),
      ) ?? {
        platform: 'copart',
        authenticated: false,
        usedCachedSession: session.usedCachedSession,
        extractedData: message,
        currentUrl: session.page.url(),
        checkedAt: new Date().toISOString(),
        cookieExpiresAt: session.cookieExpiresAt,
        loginMode: session.usedCachedSession ? 'cached' : 'fresh',
      };
      const bidAudit: CopartBidExecutionAudit = {
        lotNumber,
        vehicleId: vehicle.id,
        amount: dto.amount,
        accepted: false,
        message,
        checkedAt: new Date().toISOString(),
        currentUrl: session.page.url(),
        liveBidStatus: null,
        liveCurrentBid: null,
        liveMaxBid: null,
        diagnostics,
      };
      await this.persistBidExecutionAudit(
        account,
        details,
        bidAudit,
        startedAt,
        session.cookieExpiresAt,
      );
      throw new InternalServerErrorException(message);
    } finally {
      await session.browser.close();
    }
  }

  async fetchLotImageGallery(
    auctionAccountId: string,
    lotNumber: string,
    sourceUrl?: string | null,
  ): Promise<string[]> {
    const detail = await this.fetchLotDetail(auctionAccountId, lotNumber, sourceUrl);

    return this.collectLotDetailGalleryImages(detail);
  }

  async fetchLotDetail(
    auctionAccountId: string,
    lotNumber: string,
    sourceUrl?: string | null,
  ): Promise<CopartLotDetail> {
    const account = await this.auctionAccountsService.getAutomationAccountById(auctionAccountId);

    if (account.platform !== 'copart') {
      throw new BadRequestException('Lot gallery extraction is only supported for Copart accounts');
    }

    const session = await this.createAuthenticatedSession(account);
    const canonicalLotUrl = this.buildCopartLotUrl(lotNumber);
    const targetUrl = canonicalLotUrl;

    try {
      await this.safeGoto(session.page, targetUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
      await this.waitForCopartGalleryReadiness(session.page, lotNumber);

      let detail = await this.extractCopartLotDetail(session.page, lotNumber);
      let imageUrls = this.collectLotDetailGalleryImages(detail);

      if (imageUrls.length <= 1) {
        this.logger.warn(
          `Copart gallery for lot ${lotNumber} returned ${imageUrls.length} image on the first pass; retrying after stricter readiness wait.`,
        );

        await this.safeGoto(session.page, targetUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
        await this.waitForCopartGalleryReadiness(session.page, lotNumber, {
          requireStructuredImages: true,
        });
        detail = await this.extractCopartLotDetail(session.page, lotNumber);
        imageUrls = this.collectLotDetailGalleryImages(detail);
      }

      return {
        ...detail,
        sourceUrl: canonicalLotUrl,
        imageUrl: imageUrls[0] ?? detail.imageUrl ?? null,
        imageUrls,
      };
    } finally {
      await session.browser.close();
    }
  }

  private collectLotDetailGalleryImages(detail: CopartLotDetail) {
    return detail.imageUrls.length > 0
      ? this.normalizeCopartGalleryImages(detail.imageUrls)
      : detail.imageUrl
        ? this.normalizeCopartGalleryImages([detail.imageUrl])
        : [];
  }

  private normalizeCopartGalleryImages(imageUrls: string[]) {
    const preferredByAssetKey = new Map<string, string>();

    for (const imageUrl of imageUrls) {
      const assetKey = this.getCopartGalleryAssetKey(imageUrl);
      const currentImage = preferredByAssetKey.get(assetKey);

      if (!currentImage || this.compareCopartGalleryImagePriority(imageUrl, currentImage) < 0) {
        preferredByAssetKey.set(assetKey, imageUrl);
      }
    }

    return Array.from(preferredByAssetKey.values());
  }

  private getCopartGalleryAssetKey(imageUrl: string) {
    try {
      const url = new URL(imageUrl);
      const fileName = url.pathname.split('/').pop() ?? imageUrl;

      return fileName.replace(/_(?:v?(?:thb|ful|hrs|big))(?=\.[a-z]+(?:\?|$))/i, '');
    } catch {
      return imageUrl.replace(/_(?:v?(?:thb|ful|hrs|big))(?=\.[a-z]+(?:\?|$))/i, '');
    }
  }

  private compareCopartGalleryImagePriority(candidate: string, current: string) {
    const variantRank = (value: string) => {
      if (/_v(?:thb|ful|hrs|big)(?=\.[a-z]+(?:\?|$))/i.test(value)) {
        return 5;
      }

      if (/_ful(?=\.[a-z]+(?:\?|$))/i.test(value)) {
        return 0;
      }

      if (/_hrs(?=\.[a-z]+(?:\?|$))/i.test(value)) {
        return 1;
      }

      if (/_big(?=\.[a-z]+(?:\?|$))/i.test(value)) {
        return 2;
      }

      if (/_thb(?=\.[a-z]+(?:\?|$))/i.test(value)) {
        return 3;
      }

      return 4;
    };

    return variantRank(candidate) - variantRank(current);
  }

  private async waitForCopartGalleryReadiness(
    page: any,
    lotNumber: string,
    options: { requireStructuredImages?: boolean } = {},
  ) {
    await page
      .waitForFunction(
        (currentLotNumber: string, requireStructuredImages: boolean) => {
          const normalize = (value: unknown) =>
            String(value ?? '')
              .replace(/\s+/g, ' ')
              .trim();
          const hasGalleryAssetUrls = (value: string) => {
            const normalizedValue = value.toLowerCase();

            if (
              !normalizedValue ||
              normalizedValue.includes('copart-logo') ||
              normalizedValue.includes('cookielaw')
            ) {
              return false;
            }

            if (/_v(?:thb|ful|hrs|big)(?=\.[a-z]+(?:\?|$))/i.test(normalizedValue)) {
              return false;
            }

            return (
              normalizedValue.includes('copart') &&
              (normalizedValue.includes('/lotimages/') ||
                normalizedValue.includes('/lpp/') ||
                normalizedValue.includes('-lpp/') ||
                normalizedValue.includes('pdoc')) &&
              /\.(jpg|jpeg|png|webp)(\?|$)/i.test(normalizedValue)
            );
          };
          const angularRef = (window as any).angular;
          const candidates = [
            document.body,
            document.documentElement,
            document.querySelector('[ng-app]'),
            document.querySelector('[data-ng-app]'),
          ].filter(Boolean);
          let hasStartupRestService = false;

          for (const candidate of candidates) {
            const injector = angularRef?.element(candidate).injector?.();
            if (!injector?.get) {
              continue;
            }

            try {
              const startupRestService = injector.get('startupRestService');
              if (startupRestService?.getLotImages) {
                hasStartupRestService = true;
                if (!requireStructuredImages) {
                  return true;
                }
              }

              const lotDetails = injector.get('lotDetails');
              if (lotDetails?.lotNumber === currentLotNumber) {
                if (!requireStructuredImages) {
                  return true;
                }

                hasStartupRestService =
                  hasStartupRestService || Boolean(startupRestService?.getLotImages);
              }

              const structuredImages = Array.isArray(lotDetails?.imageList)
                ? lotDetails.imageList
                : [];
              const structuredImageCount = structuredImages
                .map((entry: any) =>
                  normalize(entry?.fullUrl || entry?.highResUrl || entry?.image360Url),
                )
                .filter((value: string) => hasGalleryAssetUrls(value)).length;

              if (structuredImageCount > 1) {
                return true;
              }
            } catch {
              // Ignore injector misses while the page bootstraps.
            }
          }

          const imageCandidates = Array.from(document.images)
            .flatMap((image) => [
              image.currentSrc,
              image.getAttribute('src'),
              image.getAttribute('data-src'),
              image.getAttribute('data-zoom-image'),
            ])
            .map((value) => normalize(value))
            .filter((value) => hasGalleryAssetUrls(value));
          const uniqueImageCount = new Set(imageCandidates).size;
          const urlLooksReady = /\/lot\/|\/Photos/i.test(location.href);
          const lotTextPresent = document.body?.innerText?.includes(currentLotNumber);

          if (requireStructuredImages) {
            return (hasStartupRestService && uniqueImageCount > 1) || uniqueImageCount > 1;
          }

          return (
            (hasStartupRestService || urlLooksReady) &&
            Boolean(lotTextPresent || uniqueImageCount > 0)
          );
        },
        { timeout: 20000 },
        lotNumber,
        options.requireStructuredImages ?? false,
      )
      .catch(() => undefined);

    await randomDelay(1200, 2200);
  }

  private async createAuthenticatedSession(
    account: AuctionAutomationAccount,
    options: {
      isVerification?: boolean;
      requireBrowserless?: boolean;
      targetUrl?: string;
      linkedByUser?: { id: string; email: string };
    } = {},
  ): Promise<AuthenticatedCopartSession> {
    const targetLoginUrl = this.configService.copartLoginUrl;
    const dashboardUrl = this.configService.copartDashboardUrl;
    const userAgent = this.configService.scraperUserAgent || DEFAULT_USER_AGENT;
    const usernameSelectors = this.configService.scraperUsernameSelectors;
    const passwordSelectors = this.configService.scraperPasswordSelectors;
    const loginButtonSelectors = this.configService.scraperLoginButtonSelectors;
    const cookieButtonSelectors = this.configService.scraperCookieButtonSelectors;
    const executablePath = this.resolveBrowserExecutablePath();

    const viewportWidth = Math.floor(Math.random() * (1920 - 1366 + 1)) + 1366;
    const viewportHeight = Math.floor(Math.random() * (1080 - 768 + 1)) + 768;
    const browser = await this.launchBrowser(executablePath, viewportWidth, viewportHeight, {
      dealerId: account.dealerId,
      requireBrowserless: options.requireBrowserless,
    });
    const page = await this.createConfiguredPage(browser, {
      viewportWidth,
      viewportHeight,
      userAgent,
    });

    let usedCachedSession = false;
    let cookieExpiresAt: string | null = null;
    const browserlessSession = options.requireBrowserless;
    const sessionReadyWaitUntil = browserlessSession ? 'domcontentloaded' : 'networkidle2';
    const cachedSessionValidationUrl = dashboardUrl;
    const authenticatedLandingUrl =
      browserlessSession && options.targetUrl ? options.targetUrl : dashboardUrl;

    const savedSession = await this.auctionAccountsService.loadSessionState(account.id);
    if (savedSession && savedSession.cookies.length > 0 && !options.isVerification) {
      usedCachedSession = true;
      cookieExpiresAt = savedSession.expiresAt;
      await page.setCookie(
        ...savedSession.cookies.map((cookie) => this.normalizeStoredCookieForPuppeteer(cookie)),
      );
      await this.safeGoto(page, cachedSessionValidationUrl, {
        waitUntil: sessionReadyWaitUntil,
        timeout: 60000,
      });

      const loggedIn = await this.hasReachedAuthenticatedState(page, {
        loginUrl: targetLoginUrl,
        dashboardUrl,
        usernameSelectors,
        passwordSelectors,
      });

      if (!loggedIn) {
        usedCachedSession = false;
        cookieExpiresAt = null;
        await this.resetCopartPageState(page);
      } else if (authenticatedLandingUrl !== cachedSessionValidationUrl) {
        await this.safeGotoWithAuctionDashboardFallback(page, authenticatedLandingUrl, {
          waitUntil: 'domcontentloaded',
          timeout: 60000,
        });
      }
    }

    if (!usedCachedSession) {
      await this.safeGoto(page, targetLoginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

      const { usernameSelector, passwordSelector, loginButtonSelector } =
        await this.waitForLoginSurface(page, {
          usernameSelectors,
          passwordSelectors,
          loginButtonSelectors,
          cookieButtonSelectors,
        });

      await this.simulateHumanTyping(page, usernameSelector, account.email);
      await randomDelay(800, 1500);
      await this.simulateHumanTyping(page, passwordSelector, account.password);
      await randomDelay(500, 1200);
      await page.click(loginButtonSelector);

      await this.waitForPostLoginState(page, options.isVerification);

      const loggedIn = await this.hasReachedAuthenticatedState(page, {
        loginUrl: targetLoginUrl,
        dashboardUrl,
        usernameSelectors,
        passwordSelectors,
      });

      if (!loggedIn) {
        throw new Error(
          'Login did not reach an authenticated state. Check the stored credentials or Copart verification requirements.',
        );
      }

      await this.acceptCopartCookieConsent(page);
      cookieExpiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      await this.auctionAccountsService.saveSessionState(
        account.id,
        {
          savedAt: new Date().toISOString(),
          expiresAt: cookieExpiresAt,
          cookies: (await page.cookies()).map((cookie: CookieParam) =>
            this.formatCookieForExtensionSchema(cookie),
          ),
          ...(options.linkedByUser
            ? {
                linkedByUserId: options.linkedByUser.id,
                linkedByUserEmail: options.linkedByUser.email,
                linkedAt: new Date().toISOString(),
              }
            : {}),
          copartEmail: account.email,
        } satisfies AuctionSessionState,
        {
          copartEmail: account.email,
          copartPassword: account.password,
          linkedByUserId: options.linkedByUser?.id,
          linkedByUserEmail: options.linkedByUser?.email,
        },
      );
      await this.safeGotoWithAuctionDashboardFallback(page, authenticatedLandingUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000,
      });
    }

    await this.acceptCopartCookieConsent(page);

    if (browserlessSession) {
      await randomDelay(250, usedCachedSession ? 500 : 900);
    } else {
      await randomDelay(2500, 4000);
    }

    return {
      browser,
      page,
      usedCachedSession,
      cookieExpiresAt,
    };
  }

  private async createConfiguredPage(
    browser: any,
    options: {
      viewportWidth?: number;
      viewportHeight?: number;
      userAgent?: string;
    } = {},
  ) {
    const page = await browser.newPage();

    if (
      this.configService.useProxy &&
      this.configService.proxyUsername &&
      this.configService.proxyPassword
    ) {
      await page.authenticate({
        username: this.configService.proxyUsername,
        password: this.configService.proxyPassword,
      });
    }

    await page.setViewport({
      width: options.viewportWidth ?? 1440,
      height: options.viewportHeight ?? 900,
    });
    await page.setUserAgent(
      options.userAgent ?? (this.configService.scraperUserAgent || DEFAULT_USER_AGENT),
    );

    return page;
  }

  private async resetCopartPageState(page: any) {
    const existingCookies = await page.cookies().catch(() => []);

    if (existingCookies.length > 0) {
      await page.deleteCookie(...existingCookies).catch(() => undefined);
    }

    await page
      .evaluate(async () => {
        try {
          window.localStorage?.clear();
          window.sessionStorage?.clear();
        } catch {
          // Ignore storage access failures while resetting Copart state.
        }

        if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
          return;
        }

        try {
          const databases = await indexedDB.databases();
          await Promise.all(
            databases
              .map((entry) => entry.name)
              .filter((name): name is string => Boolean(name))
              .map(
                (name) =>
                  new Promise<void>((resolve) => {
                    const request = indexedDB.deleteDatabase(name);
                    request.onsuccess = () => resolve();
                    request.onerror = () => resolve();
                    request.onblocked = () => resolve();
                  }),
              ),
          );
        } catch {
          // Ignore IndexedDB cleanup failures while resetting Copart state.
        }
      })
      .catch(() => undefined);

    await page.goto('about:blank', { waitUntil: 'load', timeout: 15000 }).catch(() => undefined);
  }

  private async extractCopartLotDetail(page: any, lotNumber: string): Promise<CopartLotDetail> {
    return page.evaluate(async (currentLotNumber: string) => {
      const normalize = (value: unknown) =>
        String(value ?? '')
          .replace(/\s+/g, ' ')
          .trim();
      const parseCurrencyValue = (value: string | null) => {
        if (!value) {
          return null;
        }

        const match = value.replace(/,/g, '').match(/\$?\s*([0-9]+(?:\.[0-9]+)?)/);

        return match ? Number(match[1]) : null;
      };
      const parseSaleDate = (value: string | null) => {
        if (!value) {
          return null;
        }

        const normalizedValue = value.replace(/\b([A-Za-z]{3})\./g, '$1');
        const parsed = Date.parse(normalizedValue);

        return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
      };
      const isLikelyPhotoUrl = (value: string) => {
        const normalizedValue = value.toLowerCase();

        if (!normalizedValue || normalizedValue.endsWith('.svg')) {
          return false;
        }

        if (normalizedValue.includes('/images/lot-details/')) {
          return false;
        }

        if (normalizedValue.includes('copart-logo') || normalizedValue.includes('cookielaw')) {
          return false;
        }

        if (/_v(?:thb|ful|hrs|big)(?=\.[a-z]+(?:\?|$))/i.test(normalizedValue)) {
          return false;
        }

        return (
          normalizedValue.includes('copart') &&
          (normalizedValue.includes('/lotimages/') ||
            normalizedValue.includes('/lpp/') ||
            normalizedValue.includes('-lpp/') ||
            normalizedValue.includes('pdoc')) &&
          /\.(jpg|jpeg|png|webp)(\?|$)/i.test(normalizedValue)
        );
      };

      const isMeaningfulHighlight = (value: string) => {
        const normalizedValue = value.toLowerCase();

        if (!value || value.length < 3 || value.length > 80) {
          return false;
        }

        if (
          normalizedValue.includes('{{') ||
          normalizedValue.includes('app.label') ||
          normalizedValue.includes('locale.messages')
        ) {
          return false;
        }

        return !['help center', 'watchlist', 'remove'].includes(normalizedValue);
      };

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

      const bodyLines = Array.from(
        new Set(
          document.body.innerText
            .split('\n')
            .map((line) => normalize(line))
            .filter(Boolean),
        ),
      );
      const metadataLabels = [
        'VIN',
        'Lot number',
        'Lane/Item',
        'Sale name',
        'Location',
        'Title code',
        'Odometer',
        'Primary damage',
        'Secondary damage',
        'Cylinders',
        'Color',
        'Has key',
        'Engine type',
        'Transmission',
        'Vehicle type',
        'Drivetrain',
        'Fuel',
        'Sale date',
        'Est. Retail value',
        'Actual cash value',
        'Highlights',
        'Notes',
      ];
      const isMetadataLabel = (value: string) => {
        const normalizedValue = value.toLowerCase();

        return metadataLabels.some((label) => {
          const normalizedLabel = label.toLowerCase();
          return normalizedValue === normalizedLabel || normalizedValue === `${normalizedLabel}:`;
        });
      };
      const extractLabelValue = (
        labels: string[],
        options?: { includeContinuations?: boolean; maxContinuations?: number },
      ) => {
        const includeContinuations = options?.includeContinuations ?? true;
        const maxContinuations = options?.maxContinuations ?? 2;

        for (let index = 0; index < bodyLines.length; index += 1) {
          const line = bodyLines[index];
          const matchingLabel = labels.find((label) => {
            const normalizedLabel = label.toLowerCase();
            const normalizedLine = line.toLowerCase();

            return (
              normalizedLine === normalizedLabel ||
              normalizedLine === `${normalizedLabel}:` ||
              normalizedLine.startsWith(`${normalizedLabel}:`)
            );
          });

          if (!matchingLabel) {
            continue;
          }

          const values: string[] = [];
          const inlineValue = normalize(line.slice(matchingLabel.length + 1));

          if (inlineValue) {
            values.push(inlineValue);
          }

          if (includeContinuations) {
            for (
              let nextIndex = index + 1;
              nextIndex < bodyLines.length &&
              values.length < maxContinuations + (inlineValue ? 1 : 0);
              nextIndex += 1
            ) {
              const nextLine = bodyLines[nextIndex];

              if (!nextLine || isMetadataLabel(nextLine)) {
                break;
              }

              values.push(nextLine);
            }
          }

          return values.length > 0 ? values.join(' ') : null;
        }

        return null;
      };

      const collectStructuredImages = async () => {
        try {
          const angularRef = (window as any).angular;
          if (!angularRef?.element) {
            return [] as Array<{
              imageTypeCode: string | null;
              fullUrl: string | null;
              highResUrl: string | null;
              image360Url: string | null;
            }>;
          }

          const candidates = [
            document.body,
            document.documentElement,
            document.querySelector('[ng-app]'),
            document.querySelector('[data-ng-app]'),
          ].filter(Boolean);

          let startupRestService: any = null;

          for (const candidate of candidates) {
            const injector = angularRef.element(candidate).injector?.();
            if (injector?.get) {
              try {
                startupRestService = injector.get('startupRestService');
              } catch {
                startupRestService = null;
              }
            }

            if (startupRestService?.getLotImages) {
              break;
            }
          }

          if (!startupRestService?.getLotImages) {
            return [] as Array<{
              imageTypeCode: string | null;
              fullUrl: string | null;
              highResUrl: string | null;
              image360Url: string | null;
            }>;
          }

          const payload = await new Promise<any>((resolve) => {
            let settled = false;
            const finish = (value: any) => {
              if (settled) {
                return;
              }

              settled = true;
              resolve(value);
            };

            window.setTimeout(() => finish(null), 8000);

            try {
              startupRestService.getLotImages(currentLotNumber, (response: any) =>
                finish(response),
              );
            } catch {
              finish(null);
            }
          });

          const content =
            payload?.data?.imagesList?.content ?? payload?.data?.data?.imagesList?.content;

          if (!Array.isArray(content)) {
            return [] as Array<{
              imageTypeCode: string | null;
              fullUrl: string | null;
              highResUrl: string | null;
              image360Url: string | null;
            }>;
          }

          return content.map((entry) => ({
            imageTypeCode: normalize(entry?.imageTypeCode) || null,
            fullUrl: toAbsoluteUrl(normalize(entry?.fullUrl)) ?? null,
            highResUrl: toAbsoluteUrl(normalize(entry?.highResUrl)) ?? null,
            image360Url: toAbsoluteUrl(normalize(entry?.image360Url)) ?? null,
          }));
        } catch {
          return [] as Array<{
            imageTypeCode: string | null;
            fullUrl: string | null;
            highResUrl: string | null;
            image360Url: string | null;
          }>;
        }
      };

      const structuredImagesList = await collectStructuredImages();
      const structuredPrimaryImage =
        structuredImagesList.find((entry) => entry.imageTypeCode === 'IMG' && entry.fullUrl)
          ?.fullUrl ??
        structuredImagesList.find((entry) => entry.imageTypeCode === 'IMG' && entry.highResUrl)
          ?.highResUrl ??
        structuredImagesList.find((entry) => entry.fullUrl)?.fullUrl ??
        structuredImagesList.find((entry) => entry.highResUrl)?.highResUrl ??
        structuredImagesList.find((entry) => entry.image360Url)?.image360Url ??
        null;
      const structuredImageUrls = structuredImagesList
        .map((entry) => entry.fullUrl ?? entry.highResUrl ?? entry.image360Url)
        .filter((value): value is string => Boolean(value));

      const candidateImages = Array.from(document.querySelectorAll('img'))
        .flatMap((image) => {
          const src = image.getAttribute('src');
          const dataSrc = image.getAttribute('data-src');
          const dataLazy = image.getAttribute('data-lazy');
          const dataZoom = image.getAttribute('data-zoom-image');
          const srcSet = image.getAttribute('srcset');
          const srcSetEntries = srcSet
            ? srcSet
                .split(',')
                .map((entry) => entry.trim().split(' ')[0])
                .filter(Boolean)
            : [];

          return [src, dataSrc, dataLazy, dataZoom, ...srcSetEntries]
            .map((value) => normalize(value))
            .filter(Boolean)
            .map((value) => toAbsoluteUrl(value));
        })
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const extractUrlMatches = (value: string) => {
        const decoded = value.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
        const matches = decoded.match(
          /https?:\/\/[^"'\s]+?(?:lotimages|\/lpp\/)[^"'\s]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?/gi,
        );

        return matches ?? [];
      };

      const scriptImages = Array.from(document.scripts)
        .flatMap((script) => extractUrlMatches(script.textContent ?? ''))
        .map((value) => normalize(value))
        .filter(Boolean)
        .map((value) => toAbsoluteUrl(value))
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const metaImages = [
        document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
        document.querySelector('meta[name="twitter:image"]')?.getAttribute('content'),
      ]
        .map((value) => normalize(value))
        .filter(Boolean)
        .map((value) => toAbsoluteUrl(value))
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const backgroundImages = Array.from(document.querySelectorAll('[style*="background-image"]'))
        .map((node) => node.getAttribute('style') ?? '')
        .map((style) => style.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? '')
        .map((value) => normalize(value))
        .filter(Boolean)
        .map((value) => toAbsoluteUrl(value))
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const attributeImages = Array.from(document.querySelectorAll('*'))
        .flatMap((node) => node.getAttributeNames().map((name) => node.getAttribute(name)))
        .map((value) => normalize(value))
        .filter(Boolean)
        .flatMap((value) => (value.includes('http') ? [value] : extractUrlMatches(value)))
        .map((value) => normalize(value))
        .filter(Boolean)
        .map((value) => toAbsoluteUrl(value))
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const htmlImages = extractUrlMatches(document.documentElement.innerHTML)
        .map((value) => normalize(value))
        .filter(Boolean)
        .map((value) => toAbsoluteUrl(value))
        .filter((value): value is string => Boolean(value))
        .filter((value) => isLikelyPhotoUrl(value));

      const imageUrls = Array.from(
        new Set(
          structuredImageUrls.length > 0
            ? structuredImageUrls
            : [
                ...candidateImages,
                ...metaImages,
                ...backgroundImages,
                ...scriptImages,
                ...attributeImages,
                ...htmlImages,
              ],
        ),
      ).slice(0, 24);
      const displayTitle = normalize(document.querySelector('h1')?.textContent);
      const titleCandidates = [
        displayTitle,
        normalize(document.querySelector('meta[property="og:title"]')?.getAttribute('content')),
        normalize(document.title),
      ].filter(Boolean);
      const title =
        titleCandidates.find((value) => !value.startsWith('Online Car Auctions')) ?? null;
      const sellerIndex = bodyLines.findIndex(
        (line) => /^seller$/i.test(line) || /^seller:/i.test(line),
      );
      const sellerName =
        sellerIndex >= 0
          ? (bodyLines
              .slice(sellerIndex + 1)
              .find((line) => line && !/^seller$/i.test(line) && !/^lot #/i.test(line)) ?? null)
          : null;
      const titleMatch = (displayTitle || title || '').match(/^(\d{4})\s+([^\s]+)\s*(.*)$/i);
      const year = titleMatch ? Number(titleMatch[1]) : null;
      const make = titleMatch ? normalize(titleMatch[2]) || null : null;
      const model = titleMatch ? normalize(titleMatch[3]) || null : null;
      const vin = extractLabelValue(['VIN'], { includeContinuations: false, maxContinuations: 0 });
      const extractedLotNumber =
        extractLabelValue(['Lot number'], {
          includeContinuations: false,
          maxContinuations: 0,
        })?.replace(/\D/g, '') || currentLotNumber;
      const saleLocation = extractLabelValue(['Location'], {
        includeContinuations: false,
        maxContinuations: 0,
      });
      const titleCode = extractLabelValue(['Title code']);
      const damage =
        extractLabelValue(['Primary damage'], {
          includeContinuations: false,
          maxContinuations: 0,
        }) ?? extractLabelValue(['Damage'], { includeContinuations: false, maxContinuations: 0 });
      const odometer = extractLabelValue(['Odometer']);
      const estimatedValueText = extractLabelValue(['Est. Retail value', 'Actual cash value']);
      const saleDateText = extractLabelValue(['Sale date', 'Sale Date']);
      const specificationLabels = [
        ['Title Code', ['Title code']],
        ['Odometer', ['Odometer']],
        ['Primary Damage', ['Primary damage', 'Damage']],
        ['Estimated Retail Value', ['Est. Retail value', 'Actual cash value']],
        ['Cylinders', ['Cylinders']],
        ['Color', ['Color']],
        ['Has Key', ['Has key', 'Keys']],
        ['Engine Type', ['Engine type', 'Engine']],
        ['Transmission', ['Transmission']],
        ['Vehicle Type', ['Vehicle type']],
        ['Drivetrain', ['Drivetrain']],
        ['Fuel', ['Fuel']],
        ['Sale Date', ['Sale date']],
        ['Highlights', ['Highlights']],
        ['Notes', ['Notes']],
      ] as const;
      const specifications = Object.fromEntries(
        specificationLabels.flatMap(([label, labels]) => {
          const value = extractLabelValue([...labels], {
            includeContinuations: true,
            maxContinuations: label === 'Title Code' || label === 'Odometer' ? 2 : 1,
          });
          return value ? [[label, value]] : [];
        }),
      );
      const descriptionParts = [
        saleLocation ? `Location: ${saleLocation}` : null,
        titleCode ? `Title: ${titleCode}` : null,
        damage ? `Damage: ${damage}` : null,
      ].filter((value): value is string => Boolean(value));

      const knownHighlights = [
        'Run and Drive',
        'Engine Starts',
        'Keys Available',
        'Enhanced Vehicles',
        'Pure Sale Item',
        'Buy It Now',
        'No License Required',
        'Offsite Sale',
        'Rental Vehicle',
        'Fleet/Lease',
        'Salvage Title',
        'Clean Title',
        'Bill of Sale',
        'Repo',
      ];

      const selectorHighlights = Array.from(
        document.querySelectorAll(
          '[class*="highlight"], [class*="badge"], [class*="chip"], [class*="flag"], [data-uname*="highlight"]',
        ),
      )
        .map((node) => normalize(node.textContent))
        .filter((value) => isMeaningfulHighlight(value));

      const keywordHighlights = knownHighlights.filter((highlight) =>
        bodyLines.some((line) => line.toLowerCase().includes(highlight.toLowerCase())),
      );

      const sellerHighlights = Array.from(new Set([...selectorHighlights, ...keywordHighlights]))
        .filter((value) => isMeaningfulHighlight(value))
        .slice(0, 8);

      return {
        lotNumber: extractedLotNumber,
        sourceUrl: `https://www.copart.com/lot/${extractedLotNumber}`,
        year,
        make,
        model,
        vin,
        location: saleLocation,
        titleCode,
        damage,
        odometer,
        estimatedValue: parseCurrencyValue(estimatedValueText),
        auctionDate: parseSaleDate(saleDateText),
        description: descriptionParts.length > 0 ? descriptionParts.join(' | ') : null,
        imageUrl: structuredPrimaryImage ?? imageUrls[0] ?? null,
        imageUrls,
        sellerName,
        saleTitle: displayTitle || title,
        sellerHighlights,
        specifications,
      };
    });
  }

  private async collectAndPersistAccountSnapshot(
    account: AuctionAutomationAccount,
    page: any,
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
    const extraction = await this.extractDashboardData(
      page,
      this.configService.scraperExtractionSelectors,
    );
    const pageSnapshots = options.includeHistoricalData
      ? this.normalizePageSnapshots(await this.extractPageSnapshots(page, COPART_PAGE_TARGETS))
      : [];
    if (options.includeHistoricalData) {
      this.logCopartSnapshotMetrics(account.id, pageSnapshots);
    }
    const syncSummary = options.syncVehiclesAndBids
      ? await this.syncCopartSnapshots(account.dealerId, account.id, pageSnapshots)
      : undefined;
    const enrichedPageSnapshots = options.includeHistoricalData
      ? await this.enrichPageSnapshotsWithLotDetails(page, pageSnapshots)
      : [];
    const extractedData = extraction.summary;

    // Scrape the auction calendar so it is available immediately after sync
    // without requiring a separate on-demand browser launch.
    let auctionCalendar: CopartAuctionCalendarResponse | null = null;
    if (options.includeHistoricalData) {
      try {
        auctionCalendar = await this.scrapeAuctionCalendarPage(page);
        this.logger.log(
          `Auction calendar synced for account ${account.id}: ${auctionCalendar.totalEntries} entries across ${auctionCalendar.days.length} days`,
        );
      } catch (calendarError) {
        const calendarMessage =
          calendarError instanceof Error ? calendarError.message : String(calendarError);
        this.logger.warn(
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
      const dashboardTargetUrl = `${this.configService.copartDashboardUrl}?auctionDetails=23-CC`;
      await this.safeGoto(page, dashboardTargetUrl, {
        waitUntil: 'networkidle2',
        timeout: 60000,
      });
      // Allow redirects to settle so g2auction cookies are fully issued.
      await randomDelay(2000, 3500);

      const dashboardCookies = await page.cookies(this.configService.copartDashboardUrl);
      const g2Cookies = await page
        .cookies('https://g2auction.copart.com/')
        .catch(() => [] as CookieParam[]);
      const mergedCookies = this.normalizeCopartCookies([...dashboardCookies, ...g2Cookies]);

      const cookieExpiresAt =
        options.cookieExpiresAt ?? new Date(Date.now() + SESSION_TTL_MS).toISOString();

      await this.auctionAccountsService.saveSessionState(account.id, {
        savedAt: new Date().toISOString(),
        expiresAt: cookieExpiresAt,
        cookies: mergedCookies.map((cookie: CookieParam) =>
          this.formatCookieForExtensionSchema(cookie),
        ),
        copartEmail: account.email,
        ...(options.linkedByUserId
          ? {
              linkedByUserId: options.linkedByUserId,
              linkedByUserEmail: options.linkedByUserEmail,
              linkedAt: new Date().toISOString(),
            }
          : {}),
      });

      this.logger.log(
        `Captured g2auction cookies during sync for account ${account.id}: dashboardCookieCount=${dashboardCookies.length}, g2CookieCount=${g2Cookies.length}`,
      );
    } catch (g2CookieError) {
      const g2CookieMessage =
        g2CookieError instanceof Error ? g2CookieError.message : String(g2CookieError);
      this.logger.warn(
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

    await this.auctionAccountsService.updateRunMetadata(account.id, {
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

  private logCopartSnapshotMetrics(accountId: string, pageSnapshots: CopartPageSnapshot[]): void {
    const lotsByPage = new Map<string, Set<string>>();
    const pageMetrics = pageSnapshots.map((snapshot) => {
      const uniqueLots = new Set<string>();
      const duplicateLots = new Set<string>();
      let missingLotCount = 0;

      for (const row of snapshot.rows) {
        const lotNumber =
          typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;

        if (!lotNumber) {
          missingLotCount += 1;
          continue;
        }

        if (uniqueLots.has(lotNumber)) {
          duplicateLots.add(lotNumber);
          continue;
        }

        uniqueLots.add(lotNumber);
      }

      lotsByPage.set(snapshot.key, uniqueLots);

      return {
        key: snapshot.key,
        rows: snapshot.rows.length,
        uniqueLots: uniqueLots.size,
        missingLots: missingLotCount,
        duplicateLots: duplicateLots.size,
        duplicateLotSamples: Array.from(duplicateLots).slice(0, 5),
      };
    });

    const myBidsLots = lotsByPage.get('my-bids') ?? new Set<string>();
    const lotsWonLots = lotsByPage.get('lots-won') ?? new Set<string>();
    const overlappingLots = Array.from(lotsWonLots).filter((lotNumber) =>
      myBidsLots.has(lotNumber),
    );

    this.logger.log(
      `Copart snapshot metrics for ${accountId}: ${JSON.stringify({
        pages: pageMetrics,
        overlap: {
          myBidsAndLotsWon: overlappingLots.length,
          sampleLots: overlappingLots.slice(0, 10),
        },
      })}`,
    );
  }

  private async persistBidExecutionAudit(
    account: AuctionAutomationAccount,
    details: AuctionRunDetails,
    audit: CopartBidExecutionAudit,
    startedAt: Date,
    cookieExpiresAt: string | null,
  ): Promise<void> {
    const updatedDetails: AuctionRunDetails = {
      ...details,
      extractedData: audit.message,
      checkedAt: audit.checkedAt,
      currentUrl: audit.currentUrl,
      cookieExpiresAt,
      lastBidExecution: audit,
    };

    await this.auctionAccountsService.updateRunMetadata(account.id, {
      lastRunStatus: audit.accepted ? 'success' : 'failed',
      lastExtractedValue: audit.message,
      lastRunDetails: updatedDetails,
      lastSessionExpiresAt: cookieExpiresAt ? new Date(cookieExpiresAt) : null,
      lastRunAt: startedAt,
    });
  }

  private async openLotAndPrepareBidEntry(
    page: any,
    lotUrl: string,
    pushDiagnostic?: (
      step: string,
      status: CopartBidDiagnosticEntry['status'],
      message: string,
    ) => void,
  ): Promise<void> {
    await this.safeGoto(page, lotUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    await randomDelay(1500, 2500);
    pushDiagnostic?.('lot-open', 'success', `Loaded lot page ${lotUrl}.`);

    const cookieButtonSelector = await this.findFirstVisibleSelector(
      page,
      this.configService.scraperCookieButtonSelectors,
      1200,
    ).catch(() => null);
    if (cookieButtonSelector) {
      await page.click(cookieButtonSelector);
      await randomDelay(400, 900);
      pushDiagnostic?.('cookies', 'info', 'Accepted Copart cookie prompt on lot page.');
    }

    const triggered = await this.clickButtonByText(page, COPART_BID_TRIGGER_TEXT_PATTERNS).catch(
      () => false,
    );
    pushDiagnostic?.(
      'bid-entry',
      triggered ? 'success' : 'info',
      triggered
        ? 'Opened the Copart bid entry controls.'
        : 'Bid entry controls were already visible or did not require an extra click.',
    );
    await randomDelay(700, 1400);
  }

  private async submitBidOnLotPage(
    page: any,
    amount: number,
    pushDiagnostic?: (
      step: string,
      status: CopartBidDiagnosticEntry['status'],
      message: string,
    ) => void,
  ): Promise<void> {
    const typed = await this.fillBidAmountField(page, amount);

    if (!typed) {
      pushDiagnostic?.(
        'bid-fill',
        'error',
        'Could not find a Copart bid amount field on the lot page.',
      );
      throw new Error('Unable to find the Copart bid amount field on the lot page.');
    }
    pushDiagnostic?.(
      'bid-fill',
      'success',
      `Entered $${amount.toLocaleString()} into the Copart bid amount field.`,
    );

    await randomDelay(500, 900);

    const submitted = await this.clickButtonByText(page, COPART_BID_SUBMIT_TEXT_PATTERNS);

    if (!submitted) {
      pushDiagnostic?.('bid-submit', 'error', 'Could not find a Copart bid submission button.');
      throw new Error('Unable to find the Copart bid submission button.');
    }
    pushDiagnostic?.('bid-submit', 'success', 'Clicked the Copart bid submission button.');

    await randomDelay(900, 1600);
    const confirmed = await this.clickButtonByText(page, COPART_BID_CONFIRM_TEXT_PATTERNS).catch(
      () => false,
    );
    pushDiagnostic?.(
      'bid-confirm',
      confirmed ? 'success' : 'info',
      confirmed
        ? 'Confirmed the Copart bid in the follow-up prompt.'
        : 'No explicit follow-up confirmation prompt was detected.',
    );
    await randomDelay(2000, 3000);

    const outcome = await this.readBidSubmissionOutcome(page);
    pushDiagnostic?.(
      'bid-outcome',
      outcome === 'error' ? 'error' : outcome === 'success' ? 'success' : 'info',
      outcome === 'error'
        ? 'Copart displayed an error after bid submission.'
        : outcome === 'success'
          ? 'Copart displayed a success signal after bid submission.'
          : 'Copart did not display an explicit success or error signal after bid submission.',
    );

    if (outcome === 'error') {
      throw new Error(
        'Copart rejected the bid on the lot page. Check the bid amount or account bidding eligibility.',
      );
    }
  }

  private async launchBrowser(
    executablePath: string | undefined,
    viewportWidth: number,
    viewportHeight: number,
    options: { dealerId?: string; requireBrowserless?: boolean } = {},
  ) {
    // Prefer Browserless remote connection if configured
    const browserlessUrl = this.configService.browserlessUrl;
    const useProxy = this.configService.useProxy;
    const proxyServer = this.configService.proxyServer;
    const proxyArgs = useProxy && proxyServer ? [`--proxy-server=${proxyServer}`] : [];
    let browserlessError: unknown;
    const releaseCapacity =
      browserlessUrl && options.requireBrowserless && options.dealerId
        ? await this.browserlessCapacity.acquire(options.dealerId)
        : null;

    if (browserlessUrl) {
      const launchArgs = [`--window-size=${viewportWidth},${viewportHeight}`, ...proxyArgs];
      const launchOptions: { args: string[]; stealth?: boolean } = { args: launchArgs };
      const puppeteerCore = await import('puppeteer-core');
      const tokenCandidates = this.resolveBrowserlessTokenCandidates();

      if (tokenCandidates.length === 0) {
        tokenCandidates.push('');
      }

      for (let tokenIndex = 0; tokenIndex < tokenCandidates.length; tokenIndex += 1) {
        const token = tokenCandidates[tokenIndex];
        const wsUrl = new URL(browserlessUrl);

        if (token) {
          wsUrl.searchParams.set('token', token);
        } else {
          wsUrl.searchParams.delete('token');
        }

        wsUrl.searchParams.set('timeout', String(this.configService.browserlessTimeoutMs));

        if (this.configService.browserlessBlockAdsEnabled) {
          wsUrl.searchParams.set('blockAds', 'true');
        }

        if (this.configService.browserlessStealthEnabled) {
          launchOptions.stealth = true;
        }

        wsUrl.searchParams.set('launch', JSON.stringify(launchOptions));

        const wsEndpoint = wsUrl.toString();
        let candidateError: unknown;

        for (let attempt = 0; attempt <= BROWSERLESS_RETRY_DELAYS_MS.length; attempt += 1) {
          try {
            const browser = await puppeteerCore.default.connect({ browserWSEndpoint: wsEndpoint });
            this.logger.log(
              `Connected to Browserless remote browser${proxyArgs.length ? ' (with proxy)' : ''}`,
            );
            return releaseCapacity
              ? this.releaseBrowserlessCapacityWhenClosed(browser, releaseCapacity)
              : browser;
          } catch (error) {
            browserlessError = error;
            candidateError = error;
            const errorMessage = this.describeBrowserlessError(error);

            if (
              this.isBrowserlessRateLimitError(error) &&
              attempt < BROWSERLESS_RETRY_DELAYS_MS.length
            ) {
              if (options.dealerId)
                await this.browserlessCapacity.recordRateLimit(options.dealerId);
              const delayMs = BROWSERLESS_RETRY_DELAYS_MS[attempt];
              this.logger.warn(
                `Browserless rejected the session with 429 on attempt ${attempt + 1}. Retrying in ${delayMs}ms: ${errorMessage}`,
              );
              await new Promise((resolve) => setTimeout(resolve, delayMs));
              continue;
            }

            this.logger.warn(
              `Browserless connection failed, falling back to local browser: ${errorMessage}`,
            );
            break;
          }
        }

        if (
          candidateError &&
          this.isBrowserlessAuthError(candidateError) &&
          tokenIndex < tokenCandidates.length - 1
        ) {
          this.logger.warn(
            `Browserless authentication failed with token candidate ${tokenIndex + 1}/${tokenCandidates.length}. Retrying with alternate token source.`,
          );
          continue;
        }

        break;
      }

      await releaseCapacity?.();

      if (options.requireBrowserless && browserlessError) {
        if (this.isBrowserlessRateLimitError(browserlessError)) {
          throw new InternalServerErrorException(
            'Browserless is at capacity for the live viewer. Wait for a current viewer to finish or increase Browserless concurrency.',
          );
        }

        if (this.isBrowserlessAuthError(browserlessError)) {
          throw new InternalServerErrorException(
            `Browserless live viewer connection failed with authentication error. Verify BROWSERLESS_TOKEN on backend matches TOKEN on the Browserless service. ${this.describeBrowserlessError(browserlessError)}`,
          );
        }

        throw new InternalServerErrorException(
          `Browserless live viewer connection failed. ${this.describeBrowserlessError(browserlessError)}`,
        );
      }
    }

    if (options.requireBrowserless) {
      throw new InternalServerErrorException(
        'Browserless live viewer is unavailable because BROWSERLESS_URL is not configured.',
      );
    }

    // Fallback to local Puppeteer
    try {
      return await puppeteer.launch({
        headless: this.configService.scraperHeadless,
        ...(executablePath ? { executablePath } : {}),
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          `--window-size=${viewportWidth},${viewportHeight}`,
          ...proxyArgs,
        ],
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('Could not find Chrome')) {
        if (browserlessUrl && browserlessError) {
          if (this.isBrowserlessRateLimitError(browserlessError)) {
            throw new InternalServerErrorException(
              'Browserless is at capacity and no local browser executable is available. Increase Browserless concurrency, wait for current sessions to finish, or set SCRAPER_EXECUTABLE_PATH for local fallback.',
            );
          }

          if (this.isBrowserlessAuthError(browserlessError)) {
            throw new InternalServerErrorException(
              `Browserless authentication failed and no local browser executable was found. Verify BROWSERLESS_TOKEN on backend matches TOKEN on the Browserless service. ${this.describeBrowserlessError(browserlessError)}`,
            );
          }

          throw new InternalServerErrorException(
            `Browserless connection failed and no local browser executable was found. ${this.describeBrowserlessError(browserlessError)}`,
          );
        }

        throw new InternalServerErrorException(
          'No supported browser executable was found. Set BROWSERLESS_URL for remote browser or SCRAPER_EXECUTABLE_PATH for local.',
        );
      }

      throw error;
    }
  }

  private isBrowserlessRateLimitError(error: unknown): boolean {
    return /429|too many requests/i.test(this.describeBrowserlessError(error));
  }

  private releaseBrowserlessCapacityWhenClosed(browser: any, releaseCapacity: () => Promise<void>) {
    const close = browser.close.bind(browser);
    browser.close = async () => {
      try {
        return await close();
      } finally {
        await releaseCapacity();
      }
    };
    return browser;
  }

  private normalizeBrowserlessTokenCandidate(rawValue: string | undefined): string | null {
    if (!rawValue) {
      return null;
    }

    let token = rawValue.trim();

    if (!token) {
      return null;
    }

    const hasWrappedDoubleQuotes = token.startsWith('"') && token.endsWith('"');
    const hasWrappedSingleQuotes = token.startsWith("'") && token.endsWith("'");

    if (hasWrappedDoubleQuotes || hasWrappedSingleQuotes) {
      token = token.slice(1, -1).trim();
    }

    token = token.replace(/^\??token=/i, '').trim();

    try {
      token = decodeURIComponent(token);
    } catch {
      // Keep original token when it is not URL encoded.
    }

    return token || null;
  }

  private resolveBrowserlessTokenCandidates(): string[] {
    const candidates: string[] = [];

    try {
      const configuredToken = this.normalizeBrowserlessTokenCandidate(
        this.configService.browserlessToken,
      );

      if (configuredToken) {
        candidates.push(configuredToken);
      }
    } catch {
      // Ignore config getter errors so we can still try raw env candidates.
    }

    const envPrimary = this.normalizeBrowserlessTokenCandidate(process.env.BROWSERLESS_TOKEN);
    const envAlias = this.normalizeBrowserlessTokenCandidate(process.env.TOKEN);

    if (envPrimary) {
      candidates.push(envPrimary);
    }

    if (envAlias) {
      candidates.push(envAlias);
    }

    return Array.from(new Set(candidates));
  }

  private isBrowserlessAuthError(error: unknown): boolean {
    return /401|unauthorized|unexpected server response:\s*401/i.test(
      this.describeBrowserlessError(error),
    );
  }

  private describeBrowserlessError(error: unknown): string {
    if (error instanceof Error && error.message.trim()) {
      return error.message;
    }

    if (typeof error === 'object' && error !== null) {
      const candidate = error as { message?: unknown; error?: unknown };

      if (typeof candidate.message === 'string' && candidate.message.trim()) {
        return candidate.message;
      }

      if (candidate.error instanceof Error && candidate.error.message.trim()) {
        return candidate.error.message;
      }
    }

    return 'Unknown Browserless connection error';
  }

  private resolveBrowserExecutablePath(): string | undefined {
    if (this.configService.scraperExecutablePath) {
      return this.configService.scraperExecutablePath;
    }

    return FALLBACK_BROWSER_PATHS.find((candidatePath) => existsSync(candidatePath));
  }

  private resolveCopartWebviewTargetUrl(
    targetUrl?: string | null,
    lotNumber?: string | null,
  ): string {
    if (targetUrl?.trim()) {
      const parsed = new URL(targetUrl);
      const hostname = parsed.hostname.toLowerCase();

      if (
        parsed.protocol !== 'https:' ||
        (hostname !== 'copart.com' &&
          hostname !== 'www.copart.com' &&
          !hostname.endsWith('.copart.com'))
      ) {
        throw new BadRequestException(
          'Only https Copart URLs can be loaded inside the secure mobile auction view',
        );
      }

      return this.normalizeCopartG2BuyerLoginUrl(parsed.toString());
    }

    if (lotNumber) {
      return this.buildCopartLotUrl(lotNumber);
    }

    return this.configService.copartDashboardUrl;
  }

  private normalizeCopartG2BuyerLoginUrl(targetUrl: string): string {
    try {
      const parsedUrl = new URL(targetUrl);

      if (!this.isCopartG2BuyerLoginUrl(targetUrl)) {
        return parsedUrl.toString();
      }

      const loginTokenMatch = parsedUrl.pathname.match(/\/g2\/api\/v1\/buyer\/login\/([^/?#]+)/i);

      if (!loginTokenMatch) {
        return parsedUrl.toString();
      }

      const token = decodeURIComponent(loginTokenMatch[1] ?? '').trim();
      const parsedToken = token.match(/^COPART(\d+)([A-Za-z][A-Za-z0-9-]*)$/i);

      if (!parsedToken) {
        return parsedUrl.toString();
      }

      const normalizedYard = parsedToken[1];
      const normalizedLane = parsedToken[2].toUpperCase();
      parsedUrl.pathname = `/g2/api/v1/buyer/login/COPART${normalizedYard}${normalizedLane}`;

      if (!parsedUrl.searchParams.has('siteCode')) {
        parsedUrl.searchParams.set('siteCode', '');
      }

      if (!parsedUrl.searchParams.has('language')) {
        parsedUrl.searchParams.set('language', 'en');
      }

      return parsedUrl.toString();
    } catch {
      return targetUrl;
    }
  }

  private resolveCopartWebviewUpstreamReferer(
    requestedTargetUrl: string,
    resolvedTargetUrl: string,
  ) {
    if (resolvedTargetUrl.includes('/auctionWidget/')) {
      return requestedTargetUrl;
    }

    return resolvedTargetUrl;
  }

  private async resolvePreferredCopartAuctionUrl(page: any, targetUrl: string) {
    if (targetUrl.includes('/auctionWidget/')) {
      return targetUrl;
    }

    try {
      const parsedTargetUrl = new URL(targetUrl);

      if (parsedTargetUrl.hostname.toLowerCase() === 'g2auction.copart.com') {
        return parsedTargetUrl.toString();
      }
    } catch {
      // Keep evaluating page-derived fallback when target URL cannot be parsed.
    }

    try {
      const widgetUrl = await page.evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll('iframe[src*="/auctionWidget/"], a[href*="/auctionWidget/"]'),
        )
          .map((element) => {
            if (element instanceof HTMLIFrameElement) {
              return element.src;
            }

            if (element instanceof HTMLAnchorElement) {
              return element.href;
            }

            return null;
          })
          .filter((value): value is string => Boolean(value));

        return candidates[0] ?? null;
      });

      if (typeof widgetUrl === 'string' && widgetUrl.trim().length > 0) {
        return widgetUrl;
      }
    } catch {
      // Keep the requested target when the widget cannot be resolved from the page.
    }

    return targetUrl;
  }

  private resolveCopartAuctionDashboardFallbackUrl(
    targetUrl: string,
    yardNumber?: string | null,
    lane?: string | null,
  ): string | null {
    if (!this.isCopartG2AuctionUrl(targetUrl)) {
      return null;
    }

    try {
      const parsedTargetUrl = new URL(targetUrl);
      let resolvedYard =
        yardNumber?.trim() || parsedTargetUrl.searchParams.get('auctionId')?.trim() || '';
      let resolvedLane = lane?.trim() || parsedTargetUrl.searchParams.get('lane')?.trim() || '';

      if ((!resolvedYard || !resolvedLane) && parsedTargetUrl.searchParams.has('auctionDetails')) {
        const auctionDetails = parsedTargetUrl.searchParams.get('auctionDetails')?.trim() || '';
        const separatorIndex = auctionDetails.indexOf('-');

        if (separatorIndex > 0) {
          if (!resolvedYard) {
            resolvedYard = auctionDetails.slice(0, separatorIndex).trim();
          }

          if (!resolvedLane) {
            resolvedLane = auctionDetails.slice(separatorIndex + 1).trim();
          }
        }
      }

      if (!resolvedYard || !resolvedLane) {
        const loginTokenMatch = parsedTargetUrl.pathname.match(
          /\/g2\/api\/v1\/buyer\/login\/([^/?#]+)/i,
        );

        if (loginTokenMatch) {
          const token = decodeURIComponent(loginTokenMatch[1] ?? '').trim();
          const parsedToken = token.match(/^COPART(\d+)([A-Za-z][A-Za-z0-9-]*)$/i);

          if (parsedToken) {
            if (!resolvedYard) {
              resolvedYard = parsedToken[1];
            }

            if (!resolvedLane) {
              resolvedLane = parsedToken[2];
            }
          }
        }
      }

      if (!resolvedYard || !resolvedLane) {
        return null;
      }

      return this.buildCopartG2AuctionUrl(resolvedYard, resolvedLane);
    } catch {
      return null;
    }
  }

  private buildCopartG2AuctionUrl(yardNumber: string, lane: string): string {
    const g2Url = new URL('https://g2auction.copart.com/g2/auctions.html');
    g2Url.searchParams.set('siteLanguage', 'en');
    g2Url.searchParams.set('appId', 'g2');
    g2Url.searchParams.set('auctionId', yardNumber.trim());
    g2Url.searchParams.set('lane', lane.trim());
    return g2Url.toString();
  }

  private isCopartG2AuctionUrl(targetUrl: string): boolean {
    try {
      const parsedUrl = new URL(targetUrl);
      const path = parsedUrl.pathname.toLowerCase();

      return (
        parsedUrl.hostname.toLowerCase() === 'g2auction.copart.com' &&
        (path.includes('/g2/auctions.html') || path.includes('/g2/api/v1/buyer/login/'))
      );
    } catch {
      return false;
    }
  }

  private isCopartG2BuyerLoginUrl(targetUrl: string): boolean {
    try {
      const parsedUrl = new URL(targetUrl);

      return (
        parsedUrl.hostname.toLowerCase() === 'g2auction.copart.com' &&
        parsedUrl.pathname.toLowerCase().includes('/g2/api/v1/buyer/login/')
      );
    } catch {
      return false;
    }
  }

  private async safeGotoWithAuctionDashboardFallback(
    page: any,
    targetUrl: string,
    options: Record<string, unknown>,
    yardNumber?: string | null,
    lane?: string | null,
  ): Promise<string> {
    try {
      await this.safeGoto(page, targetUrl, options);
      return targetUrl;
    } catch (error) {
      const fallbackUrl = this.resolveCopartAuctionDashboardFallbackUrl(
        targetUrl,
        yardNumber,
        lane,
      );

      if (!fallbackUrl) {
        throw error;
      }

      this.logger.warn(
        `Navigation to ${targetUrl} failed: ${error instanceof Error ? error.message : error}. Retrying with ${fallbackUrl}.`,
      );
      await this.safeGoto(page, fallbackUrl, options);
      return fallbackUrl;
    }
  }

  private formatCookieForExtensionSchema(cookie: CookieParam): CopartMobileSessionCookie {
    const expires =
      typeof cookie.expires === 'number' && cookie.expires > 0 ? cookie.expires : undefined;
    const isSessionCookie = expires === undefined || expires === -1;
    const domain = cookie.domain || '';
    const isHostOnly = Boolean(domain) && !domain.startsWith('.');

    let sameSiteValue: 'strict' | 'lax' | 'no_restriction' | null = null;
    if (cookie.sameSite) {
      const lower = cookie.sameSite.toLowerCase();
      if (lower === 'strict') sameSiteValue = 'strict';
      else if (lower === 'lax') sameSiteValue = 'lax';
      else if (lower === 'none' || lower === 'no_restriction') sameSiteValue = 'no_restriction';
    }

    return {
      domain: cookie.domain,
      expirationDate: isSessionCookie ? null : expires,
      hostOnly: isHostOnly,
      httpOnly: Boolean(cookie.httpOnly),
      name: cookie.name,
      path: cookie.path || '/',
      sameSite: sameSiteValue,
      secure: Boolean(cookie.secure),
      session: isSessionCookie,
      storeId: null,
      value: cookie.value,
    };
  }

  private isCopartCookieDomain(domain?: string | null): boolean {
    const normalizedDomain = domain?.trim().replace(/^\./, '').toLowerCase() ?? '';

    return (
      normalizedDomain.length > 0 &&
      (normalizedDomain === 'copart.com' || normalizedDomain.endsWith('.copart.com'))
    );
  }

  private getCookieDeduplicationKey(cookie: Pick<CookieParam, 'domain' | 'path' | 'name'>): string {
    return [cookie.domain?.trim().toLowerCase() ?? '', cookie.path ?? '/', cookie.name]
      .map((value) => value || '')
      .join(':');
  }

  private normalizeCopartCookies(cookies: CookieParam[]): CookieParam[] {
    const dedupedCookies = new Map<string, CookieParam>();

    for (const cookie of cookies) {
      if (!cookie?.name || typeof cookie.value !== 'string') {
        continue;
      }

      if (!this.isCopartCookieDomain(cookie.domain)) {
        continue;
      }

      dedupedCookies.set(this.getCookieDeduplicationKey(cookie), cookie);
    }

    return Array.from(dedupedCookies.values());
  }

  private normalizeStoredCookieForPuppeteer(cookie: AuctionSessionState['cookies'][number]) {
    const { expirationDate, hostOnly, session, storeId, ...puppeteerCookie } = cookie;
    const expires =
      typeof cookie.expires === 'number'
        ? cookie.expires
        : typeof expirationDate === 'number'
          ? expirationDate
          : -1;
    const sameSite =
      cookie.sameSite === 'strict'
        ? 'Strict'
        : cookie.sameSite === 'lax'
          ? 'Lax'
          : cookie.sameSite === 'no_restriction' || cookie.sameSite === 'none'
            ? 'None'
            : cookie.sameSite;

    return {
      ...puppeteerCookie,
      expires: session ? -1 : expires,
      ...(sameSite ? { sameSite } : {}),
    } as CookieParam;
  }

  private buildCookieHeader(cookies: CookieParam[]): string {
    return this.normalizeCopartCookies(cookies)
      .filter((cookie) => Boolean(cookie.name) && typeof cookie.value === 'string')
      .map((cookie) => `${cookie.name}=${cookie.value}`)
      .join('; ');
  }

  private async findTrackedVehicleForBid(
    dealerId: string,
    auctionAccountId: string,
    vehicleId: string | undefined,
    lotNumber: string,
  ) {
    if (vehicleId) {
      const vehicle = await this.prisma.vehicle.findFirst({
        where: {
          id: vehicleId,
          dealerId,
          auctionAccountId,
        },
        select: {
          id: true,
          brokerId: true,
          customerId: true,
          dealerId: true,
          lotNumber: true,
          sourceUrl: true,
        },
      });

      if (!vehicle) {
        throw new BadRequestException('Tracked vehicle not found for this secure auction account');
      }

      if (vehicle.lotNumber !== lotNumber) {
        throw new BadRequestException('Tracked vehicle does not match the requested lot number');
      }

      return vehicle;
    }

    return this.prisma.vehicle.findFirst({
      where: {
        dealerId,
        auctionAccountId,
        lotNumber,
      },
      select: {
        id: true,
        brokerId: true,
        customerId: true,
        dealerId: true,
        lotNumber: true,
        sourceUrl: true,
      },
    });
  }

  private async createOrReuseTrackedLocalBid(params: {
    accountId: string;
    vehicleId: string;
    brokerId: string;
    customerId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
    enteredByUserId: string;
  }): Promise<{ bidId: string; created: boolean }> {
    const recentThreshold = new Date(Date.now() - 15 * 60 * 1000);
    const existingBid = await this.prisma.bid.findFirst({
      where: {
        vehicleId: params.vehicleId,
        brokerId: params.brokerId,
        customerId: params.customerId,
        auctionAccountId: params.accountId,
        enteredByUserId: params.enteredByUserId,
        status: params.status,
        amount: new Prisma.Decimal(params.amount),
        createdAt: { gte: recentThreshold },
      },
      orderBy: {
        createdAt: 'desc',
      },
      select: {
        id: true,
      },
    });

    if (existingBid) {
      return {
        bidId: existingBid.id,
        created: false,
      };
    }

    const localBid = await this.prisma.bid.create({
      data: {
        vehicleId: params.vehicleId,
        brokerId: params.brokerId,
        customerId: params.customerId,
        amount: new Prisma.Decimal(params.amount),
        status: params.status,
        source: 'live_lane',
        auctionAccountId: params.accountId,
        enteredByUserId: params.enteredByUserId,
        requestedAmount: new Prisma.Decimal(params.amount),
        approvedAmount: new Prisma.Decimal(params.amount),
      },
    });

    // Fetch dealer for activity record
    const account = await this.prisma.auctionAccount.findUnique({
      where: { id: params.accountId },
      select: { dealerId: true },
    });

    if (account) {
      await this.activityService.record({
        dealerId: account.dealerId,
        actorUserId: params.enteredByUserId,
        brokerId: params.brokerId,
        customerId: params.customerId,
        vehicleId: params.vehicleId,
        bidId: localBid.id,
        auctionAccountId: params.accountId,
        type: 'bid_submitted',
        title: 'Live bid placed',
        body: `Live bid of $${params.amount.toLocaleString('en-US')} placed on lot ${params.lotNumber} via Copart.`,
        metadata: {
          source: 'live_lane',
          status: params.status,
          lotNumber: params.lotNumber,
        },
      });
    }

    await this.notificationsService.createBidStatusAlertForBrokerId({
      brokerId: params.brokerId,
      vehicleId: params.vehicleId,
      bidId: localBid.id,
      lotNumber: params.lotNumber,
      amount: params.amount,
      status: params.status,
      source: 'copart',
    });

    return {
      bidId: localBid.id,
      created: true,
    };
  }

  private async safeGoto(page: any, url: string, options: Record<string, unknown>, retries = 3) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await page.goto(url, options);
      } catch (error) {
        if (error instanceof Error && error.message.includes('ERR_NAME_NOT_RESOLVED')) {
          throw new Error(
            `Unable to resolve host for ${url}. Check DNS or network access from the app server.`,
          );
        }

        if (attempt < retries) {
          const backoffMs = attempt * 5000;
          this.logger.warn(
            `safeGoto attempt ${attempt}/${retries} failed for ${url}: ${error instanceof Error ? error.message : error}. Retrying in ${backoffMs}ms…`,
          );
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue;
        }

        throw error;
      }
    }
  }

  private isRecoverablePageNavigationError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);

    return /detached frame|frame was detached|target closed|session closed|cannot find context with specified id/i.test(
      message,
    );
  }

  private async safeCaptureScreenshot(page: any, filePath: string) {
    if (!page || page.isClosed()) {
      return;
    }

    try {
      await page.screenshot({ path: filePath, fullPage: true });
    } catch {
      return;
    }
  }

  private normalizeUrlForComparison(value: string): string {
    try {
      const url = new URL(value);
      url.hash = '';
      return url.toString().replace(/\/$/, '');
    } catch {
      return value.replace(/\/$/, '');
    }
  }

  private async hasAnyMatchingSelector(page: any, selectors: string[]): Promise<boolean> {
    for (const selector of selectors) {
      if (await page.$(selector)) {
        return true;
      }
    }

    return false;
  }

  private async hasReachedAuthenticatedState(
    page: any,
    options: {
      loginUrl: string;
      dashboardUrl: string;
      usernameSelectors: string[];
      passwordSelectors: string[];
    },
  ): Promise<boolean> {
    if (await page.$(LOGIN_SUCCESS_SELECTOR)) {
      return true;
    }

    const currentUrl = this.normalizeUrlForComparison(page.url());
    const normalizedLoginUrl = this.normalizeUrlForComparison(options.loginUrl);
    const normalizedDashboardUrl = this.normalizeUrlForComparison(options.dashboardUrl);

    if (
      currentUrl === normalizedDashboardUrl ||
      currentUrl.startsWith(`${normalizedDashboardUrl}/`)
    ) {
      return true;
    }

    if (currentUrl !== normalizedLoginUrl && !currentUrl.includes('/login')) {
      const loginFieldsStillVisible = await this.hasAnyMatchingSelector(page, [
        ...options.usernameSelectors,
        ...options.passwordSelectors,
      ]);
      if (!loginFieldsStillVisible) {
        return true;
      }
    }

    return false;
  }

  private async waitForPostLoginState(page: any, isVerification?: boolean) {
    try {
      const waitTimeout = isVerification ? 120000 : 30000;
      await Promise.race([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: waitTimeout }),
        page.waitForSelector(LOGIN_SUCCESS_SELECTOR, { timeout: waitTimeout }),
      ]);
    } catch {
      return;
    }
  }

  private async acceptCopartCookieConsent(page: any): Promise<void> {
    const cookieButtonSelector = await this.findFirstVisibleSelector(
      page,
      this.configService.scraperCookieButtonSelectors,
      1200,
    ).catch(() => null);

    if (!cookieButtonSelector) {
      return;
    }

    await page.click(cookieButtonSelector).catch(() => undefined);
    await randomDelay(400, 900);
  }

  private async waitForLoginSurface(
    page: any,
    options: {
      usernameSelectors: string[];
      passwordSelectors: string[];
      loginButtonSelectors: string[];
      cookieButtonSelectors: string[];
    },
  ): Promise<{ usernameSelector: string; passwordSelector: string; loginButtonSelector: string }> {
    const minimumTimeoutMs = 90000;
    const configuredTimeoutMs = this.configService.browserlessUrl
      ? this.configService.browserlessTimeoutMs
      : minimumTimeoutMs;
    const timeoutAt = Date.now() + Math.max(minimumTimeoutMs, configuredTimeoutMs);

    while (Date.now() < timeoutAt) {
      const cookieButtonSelector = await this.findFirstVisibleSelector(
        page,
        options.cookieButtonSelectors,
        1000,
      ).catch(() => null);
      if (cookieButtonSelector) {
        await page.click(cookieButtonSelector).catch(() => undefined);
        await randomDelay(400, 900);
      }

      const usernameSelector = await this.findFirstVisibleSelector(
        page,
        options.usernameSelectors,
        1500,
      ).catch(() => null);
      const passwordSelector = await this.findFirstVisibleSelector(
        page,
        options.passwordSelectors,
        1500,
      ).catch(() => null);

      if (usernameSelector && passwordSelector) {
        const loginButtonSelector = await this.findFirstVisibleSelector(
          page,
          options.loginButtonSelectors,
          3000,
        ).catch(() => null);
        if (loginButtonSelector) {
          return {
            usernameSelector,
            passwordSelector,
            loginButtonSelector,
          };
        }
      }

      await this.clickButtonByText(page, COPART_LOGIN_ENTRY_TEXT_PATTERNS).catch(() => false);
      await randomDelay(800, 1500);
    }

    const currentUrl = page.url();

    if (
      currentUrl === 'chrome-error://chromewebdata/' &&
      this.configService.browserlessUrl &&
      this.configService.useProxy
    ) {
      throw new Error(
        "Copart login form did not become ready because the Browserless session hit Chrome's error page before Copart loaded. " +
          'In this Docker stack that indicates the upstream proxy challenged the request before navigation completed, typically an HTTP 407 proxy-auth failure.',
      );
    }

    throw new Error(`Copart login form did not become ready at ${currentUrl}`);
  }

  private async findFirstVisibleSelector(
    page: any,
    selectors: string[],
    timeout = 5000,
  ): Promise<string> {
    for (const selector of selectors) {
      try {
        await page.waitForSelector(selector, { visible: true, timeout });
        return selector;
      } catch {
        continue;
      }
    }

    throw new Error(`None of the selectors matched: ${selectors.join(' | ')}`);
  }

  private async simulateHumanTyping(page: any, selector: string, text: string) {
    await page.waitForSelector(selector, { visible: true });
    await page.click(selector);
    for (const character of text) {
      await page.type(selector, character, { delay: Math.floor(Math.random() * 101) + 50 });
    }
  }

  private async clickButtonByText(page: any, patterns: string[]): Promise<boolean> {
    return page.evaluate((inputPatterns: string[]) => {
      const normalizedPatterns = inputPatterns.map((pattern) => pattern.toLowerCase());
      const elements = Array.from(
        document.querySelectorAll(
          'button, a, [role="button"], input[type="submit"], input[type="button"]',
        ),
      );

      const candidate = elements.find((element) => {
        const htmlElement = element as HTMLElement;
        const style = window.getComputedStyle(htmlElement);
        const visible =
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          htmlElement.offsetParent !== null;

        if (!visible) {
          return false;
        }

        const haystack = [
          htmlElement.innerText,
          htmlElement.textContent,
          htmlElement.getAttribute('aria-label'),
          htmlElement.getAttribute('title'),
          htmlElement.getAttribute('value'),
          htmlElement.getAttribute('data-uname'),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        return normalizedPatterns.some((pattern) => haystack.includes(pattern));
      });

      if (!candidate) {
        return false;
      }

      (candidate as HTMLElement).click();
      return true;
    }, patterns);
  }

  private async fillBidAmountField(page: any, amount: number): Promise<boolean> {
    return page.evaluate(
      (inputPatterns: string[], numericAmount: number) => {
        const patterns = inputPatterns.map((pattern) => pattern.toLowerCase());
        const inputs = Array.from(document.querySelectorAll('input, textarea'));

        const candidate = inputs.find((element) => {
          const htmlElement = element as HTMLInputElement | HTMLTextAreaElement;
          const style = window.getComputedStyle(htmlElement);
          const visible =
            style.display !== 'none' &&
            style.visibility !== 'hidden' &&
            (htmlElement as HTMLElement).offsetParent !== null;

          if (!visible || htmlElement.disabled || htmlElement.readOnly) {
            return false;
          }

          const haystack = [
            htmlElement.name,
            htmlElement.id,
            htmlElement.placeholder,
            htmlElement.getAttribute('aria-label'),
            htmlElement.getAttribute('data-uname'),
            htmlElement.getAttribute('title'),
            htmlElement.type,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          return (
            patterns.some((pattern) => haystack.includes(pattern)) ||
            (htmlElement.type === 'number' && haystack.includes('bid')) ||
            haystack.includes('max') ||
            haystack.includes('prebid')
          );
        });

        if (!candidate) {
          return false;
        }

        const input = candidate as HTMLInputElement | HTMLTextAreaElement;
        const value = String(numericAmount);
        input.focus();
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
        return true;
      },
      COPART_BID_AMOUNT_PATTERNS,
      amount,
    );
  }

  private async readBidSubmissionOutcome(page: any): Promise<'success' | 'error' | 'unknown'> {
    return page.evaluate(
      (successPatterns: string[], errorPatterns: string[]) => {
        const text = (document.body.innerText || '').replace(/\s+/g, ' ').toLowerCase();

        if (errorPatterns.some((pattern) => text.includes(pattern))) {
          return 'error';
        }

        if (successPatterns.some((pattern) => text.includes(pattern))) {
          return 'success';
        }

        return 'unknown';
      },
      COPART_BID_SUCCESS_PATTERNS,
      COPART_BID_ERROR_PATTERNS,
    );
  }

  private normalizeExtractedData(value: string): string {
    return value.replace(/\s+/g, ' ').trim();
  }

  private async extractDashboardData(
    page: any,
    extractionSelectors: string[],
  ): Promise<CopartExtractionSnapshot> {
    const extractedDataRaw = await page.evaluate((selectors: string[]) => {
      const normalize = (value: unknown) =>
        String(value ?? '')
          .replace(/\s+/g, ' ')
          .trim();
      const collectText = (nodes: Element[]) =>
        nodes.map((node) => normalize(node.textContent)).filter(Boolean);
      const isUsefulName = (value: string) => {
        const normalized = value.toLowerCase();

        if (!value || value.length < 3 || value.length > 80) {
          return false;
        }

        return ![
          'dashboard',
          'logout',
          'sign out',
          'watchlist',
          'search vehicles',
          'my bids',
          'lots won',
          'auctions',
          'payments',
          'help center',
        ].some((entry) => normalized.includes(entry));
      };

      const selectorHits = selectors
        .map((selector) => ({
          selector,
          value: normalize(document.querySelector(selector)?.textContent),
        }))
        .filter((entry) => entry.value)
        .slice(0, 3);

      const anchors = Array.from(document.querySelectorAll('a')).map((anchor) => ({
        text: normalize(anchor.textContent),
        href: normalize((anchor as HTMLAnchorElement).href),
        aria: normalize(anchor.getAttribute('aria-label')).toLowerCase(),
      }));

      const headings = collectText(
        Array.from(document.querySelectorAll('h1, h2, h3, [role="heading"]')),
      );
      const bodyText = normalize(document.body.innerText).toLowerCase();
      const greeting = headings.find((heading) => heading.startsWith('Hi,'));
      const greetingName = greeting ? normalize(greeting.replace(/^Hi,\s*/i, '')) : null;
      const accountNameCandidates = Array.from(
        new Set([
          ...collectText(
            Array.from(
              document.querySelectorAll(
                'button[data-uname="userMenuDropdown"], a[data-uname="userMenuDropdown"]',
              ),
            ),
          ),
          ...collectText(
            Array.from(
              document.querySelectorAll(
                '[class*="user-name"], [class*="username"], [class*="account-name"], [class*="profile-name"]',
              ),
            ),
          ),
          ...collectText(Array.from(document.querySelectorAll('.ng-star-inserted'))),
        ]),
      );
      const accountName =
        accountNameCandidates.find((value) => isUsefulName(value)) ??
        (greetingName && isUsefulName(greetingName) ? greetingName : null);

      const hasFeature = (patterns: string[]) =>
        anchors.some((anchor) =>
          patterns.some(
            (pattern) =>
              anchor.text.toLowerCase().includes(pattern) ||
              anchor.href.toLowerCase().includes(pattern) ||
              anchor.aria.includes(pattern),
          ),
        ) || patterns.some((pattern) => bodyText.includes(pattern));

      const findUrl = (patterns: string[]) => {
        const matches = anchors.filter((anchor) =>
          patterns.some(
            (pattern) =>
              anchor.text.toLowerCase().includes(pattern) ||
              anchor.href.toLowerCase().includes(pattern) ||
              anchor.aria.includes(pattern),
          ),
        );
        const directMatch = matches.find((anchor) => Boolean(anchor.href));
        return directMatch?.href || matches[0]?.href || null;
      };

      const featureChecks = [
        { key: 'dashboard', label: 'Dashboard', patterns: ['/dashboard', 'dashboard'] },
        {
          key: 'vehicle-search',
          label: 'Vehicle Search',
          patterns: ['vehicle finder', 'search vehicles', '/vehiclefinder'],
        },
        {
          key: 'auctions',
          label: 'Auctions',
          patterns: [
            "today's auctions",
            'auction calendar',
            'join auctions',
            '/todaysauction',
            '/auctioncalendar',
            '/auctiondashboard',
          ],
        },
        { key: 'bids', label: 'Bids', patterns: ['my bids', 'bid status', '/mybids'] },
        {
          key: 'lots',
          label: 'Lots',
          patterns: [
            'lots won',
            'lots lost',
            "driver's seat",
            '/lotswon',
            '/lotslost',
            '/driverseat/mylots',
          ],
        },
        { key: 'watchlist', label: 'Watchlist', patterns: ['watchlist', '/watchlist'] },
        {
          key: 'saved-searches',
          label: 'Saved Searches',
          patterns: ['saved searches', '/savedsearch'],
        },
        {
          key: 'payments',
          label: 'Payments',
          patterns: ['payments due', 'payment history', '/member-payments'],
        },
      ];

      const modules = featureChecks.map((feature) => ({
        key: feature.key,
        label: feature.label,
        available: hasFeature(feature.patterns),
        url: findUrl(feature.patterns),
      }));

      const dashboardCounters = anchors
        .filter(
          (anchor) =>
            /\b(open items|outbid|winning|won|lost|today|tomorrow|this week|later)\b/i.test(
              anchor.text,
            ) && /\([^)]*\)/.test(anchor.text),
        )
        .slice(0, 8)
        .map((anchor) => {
          const match = anchor.text.match(/^(.*?)\s*\((.*?)\)$/);
          return {
            label: normalize(match?.[1] ?? anchor.text),
            value: normalize(match?.[2] ?? ''),
            url: anchor.href || null,
          };
        });

      const highlightedSections = headings
        .filter((heading) =>
          [
            'Finances',
            'Auctions',
            'To do list',
            'Recommended for you',
            'Bids',
            'Watchlist',
          ].includes(heading),
        )
        .slice(0, 6);

      const summaryParts = [] as string[];

      if (greeting) {
        summaryParts.push(greeting);
      }

      if (accountName && accountName !== greetingName) {
        summaryParts.push(`Account: ${accountName}`);
      }

      if (selectorHits.length > 0) {
        summaryParts.push(
          `Key metrics: ${selectorHits.map((entry) => `${entry.selector}=${entry.value}`).join(', ')}`,
        );
      }

      const enabledFeatures = modules
        .filter((module) => module.available)
        .map((module) => module.label.toLowerCase());
      if (enabledFeatures.length > 0) {
        summaryParts.push(`Access confirmed: ${enabledFeatures.join(', ')}`);
      }

      if (dashboardCounters.length > 0) {
        summaryParts.push(
          `Dashboard stats: ${dashboardCounters.map((counter) => `${counter.label} (${counter.value})`).join(', ')}`,
        );
      }

      if (highlightedSections.length > 0) {
        summaryParts.push(`Visible sections: ${highlightedSections.join(', ')}`);
      }

      return {
        summary:
          summaryParts.length > 0
            ? summaryParts.join(' | ')
            : 'Authenticated dashboard loaded, but no known auction, lot, bid, or search modules were detected.',
        accountName,
        greeting: greeting ?? null,
        selectorHits,
        modules,
        dashboardCounters,
        visibleSections: highlightedSections,
      };
    }, extractionSelectors);

    return {
      summary: this.normalizeExtractedData(extractedDataRaw.summary),
      accountName: extractedDataRaw.accountName,
      greeting: extractedDataRaw.greeting,
      selectorHits: extractedDataRaw.selectorHits,
      modules: extractedDataRaw.modules,
      dashboardCounters: extractedDataRaw.dashboardCounters,
      visibleSections: extractedDataRaw.visibleSections,
    };
  }

  private async extractPageSnapshots(
    page: any,
    pageTargets: CopartPageTarget[],
  ): Promise<CopartPageSnapshot[]> {
    const snapshots: CopartPageSnapshot[] = [];

    for (const target of pageTargets) {
      // Skip duplicate keys if we already got rows for this key
      const existingWithRows = snapshots.find((s) => s.key === target.key && s.rows.length > 0);
      if (existingWithRows) {
        this.logger.debug(
          `Skipping ${target.url} — already have ${existingWithRows.rows.length} rows for key "${target.key}"`,
        );
        continue;
      }

      const isG2Target = target.url.includes('g2auction.copart.com/g2/#/');
      await this.safeGoto(page, target.url, {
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
          this.logger.warn(
            `Today's auctions page at ${target.url} did not render expected content within timeout`,
          );
        }
      }

      const snapshot = await this.extractPaginatedPageSnapshot(page, target);

      if (target.key === 'todays-auctions' && isG2Target) {
        const rowsWithYardAndLane = snapshot.rows.filter((row) => {
          const yard = row.values['Yard number'] || row.values['Yard Number'] || row.values['Yard'];
          const lane = row.values['Lane'] || row.values['Auction Lane'];
          return Boolean(yard && lane);
        }).length;

        const laneSamples = snapshot.rows
          .map((row) => {
            const yard =
              row.values['Yard number'] || row.values['Yard Number'] || row.values['Yard'];
            const lane = row.values['Lane'] || row.values['Auction Lane'];
            if (!yard || !lane) {
              return null;
            }

            return `${yard}-${lane}`;
          })
          .filter((value): value is string => Boolean(value))
          .slice(0, 8);

        this.logger.log(
          `G2 todays-auctions scrape from ${target.url}: rows=${snapshot.rows.length}, rowsWithYardAndLane=${rowsWithYardAndLane}, emptyMessage=${snapshot.emptyMessage ?? 'none'}, laneSamples=${laneSamples.join(', ') || 'none'}`,
        );
      }

      this.logger.log(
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

  private async extractPaginatedPageSnapshot(
    page: any,
    target: CopartPageTarget,
  ): Promise<CopartPageSnapshot> {
    let mergedSnapshot: CopartPageSnapshot | null = null;
    const seenRows = new Set<string>();
    const mergedRows: CopartPageRow[] = [];

    for (let pageIndex = 0; pageIndex < COPART_MAX_TABLE_PAGES; pageIndex += 1) {
      const snapshot = await this.extractSinglePageSnapshot(page, target);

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

      if (!this.shouldContinueCopartPagination(target.key, snapshot, mergedRows.length)) {
        return collectedSnapshot;
      }

      const advanced = await this.advanceCopartPagination(page, snapshot);
      if (!advanced) {
        this.logger.warn(
          `Stopped Copart pagination early for "${target.key}" after collecting ${mergedRows.length} of ${snapshot.rowCount} rows.`,
        );
        return collectedSnapshot;
      }

      await randomDelay(1200, 2200);
    }

    this.logger.warn(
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

  private shouldContinueCopartPagination(
    targetKey: string,
    snapshot: CopartPageSnapshot,
    collectedRowCount: number,
  ): boolean {
    return (
      COPART_PAGINATED_PAGE_KEYS.has(targetKey) &&
      snapshot.rows.length > 0 &&
      snapshot.rowCount > collectedRowCount
    );
  }

  private async advanceCopartPagination(page: any, snapshot: CopartPageSnapshot): Promise<boolean> {
    const result = await page.evaluate((currentSnapshot: CopartPageSnapshot) => {
      const normalize = (value: unknown) =>
        String(value ?? '')
          .replace(/\s+/g, ' ')
          .trim();
      const signature = currentSnapshot.rows
        .slice(0, 3)
        .map((row) => JSON.stringify(row.values))
        .join('|');
      const bodyText = normalize(document.body.innerText);
      const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
      const currentStart = showingMatch?.[1] ?? null;

      const isVisible = (element: Element) => {
        const htmlElement = element as HTMLElement;
        const style = window.getComputedStyle(htmlElement);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          htmlElement.offsetParent !== null
        );
      };

      const isDisabled = (element: Element) => {
        const htmlElement = element as HTMLElement;
        const className = normalize(htmlElement.className).toLowerCase();
        return (
          htmlElement.hasAttribute('disabled') ||
          htmlElement.getAttribute('aria-disabled') === 'true' ||
          className.includes('disabled')
        );
      };

      const candidates = Array.from(document.querySelectorAll('button, a, [role="button"], li'))
        .filter((element) => isVisible(element))
        .map((element) => {
          const htmlElement = element as HTMLElement;
          const haystack = [
            htmlElement.innerText,
            htmlElement.textContent,
            htmlElement.getAttribute('aria-label'),
            htmlElement.getAttribute('title'),
            htmlElement.getAttribute('rel'),
            htmlElement.className,
            htmlElement.id,
            htmlElement.getAttribute('data-dt-idx'),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          return {
            element,
            haystack,
          };
        })
        .filter(
          ({ haystack }) =>
            haystack.includes('next') ||
            haystack.includes('paginate_button next') ||
            haystack.includes('pagination-next'),
        );

      const candidate = candidates.find(({ element }) => !isDisabled(element));
      if (!candidate) {
        return { clicked: false, currentStart, signature };
      }

      const clickable = candidate.element.matches('button, a, [role="button"]')
        ? (candidate.element as HTMLElement)
        : (candidate.element.querySelector('button, a, [role="button"]') as HTMLElement | null);

      if (!clickable || isDisabled(clickable)) {
        return { clicked: false, currentStart, signature };
      }

      clickable.click();
      return { clicked: true, currentStart, signature };
    }, snapshot);

    if (!result.clicked) {
      return false;
    }

    try {
      await page.waitForFunction(
        (previousStart: string | null, previousSignature: string) => {
          const normalize = (value: unknown) =>
            String(value ?? '')
              .replace(/\s+/g, ' ')
              .trim();
          const bodyText = normalize(document.body.innerText);
          const showingMatch = bodyText.match(
            /Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i,
          );
          const currentStart = showingMatch?.[1] ?? null;

          if (previousStart && currentStart && previousStart !== currentStart) {
            return true;
          }

          const currentSignature = Array.from(document.querySelectorAll('table tr'))
            .filter((row) => row.querySelectorAll('td').length > 0)
            .slice(0, 3)
            .map((row) => normalize(row.textContent))
            .join('|');

          return Boolean(currentSignature && currentSignature !== previousSignature);
        },
        { timeout: 15000 },
        result.currentStart,
        result.signature,
      );
      return true;
    } catch {
      return false;
    }
  }

  private async extractSinglePageSnapshot(
    page: any,
    target: CopartPageTarget,
  ): Promise<CopartPageSnapshot> {
    return page.evaluate((pageTarget: CopartPageTarget) => {
      const normalize = (value: unknown) =>
        String(value ?? '')
          .replace(/\s+/g, ' ')
          .trim();

      const isG2TodaysAuctions =
        pageTarget.key === 'todays-auctions' &&
        location.hostname.toLowerCase() === 'g2auction.copart.com';

      if (isG2TodaysAuctions) {
        const rowSelectors = [
          '.list-view__row',
          '.auction-lane-container',
          '.widget-container',
          '.lane-widget',
          '[data-auction-id]',
          '[data-sale-id]',
        ];

        const selectorText = (element: Element, selectors: string[]) => {
          for (const selector of selectors) {
            const node = element.querySelector(selector);
            const text = normalize((node as HTMLElement | null)?.innerText ?? node?.textContent);
            if (text) {
              return text;
            }
          }

          return '';
        };

        const extractAuctionLinkMetadata = (links: string[]) => {
          let yardNumber = '';
          let laneName = '';

          for (const link of links) {
            try {
              const parsed = new URL(link, location.origin);
              const auctionId = normalize(parsed.searchParams.get('auctionId'));
              const lane = normalize(parsed.searchParams.get('lane'));

              if (auctionId) {
                yardNumber = yardNumber || auctionId;
              }

              if (lane) {
                laneName = laneName || lane;
              }

              const auctionDetails = normalize(parsed.searchParams.get('auctionDetails'));
              if (auctionDetails && auctionDetails.includes('-')) {
                const separatorIndex = auctionDetails.indexOf('-');

                if (!yardNumber && separatorIndex > 0) {
                  yardNumber = normalize(auctionDetails.slice(0, separatorIndex));
                }

                if (!laneName && separatorIndex > 0) {
                  laneName = normalize(auctionDetails.slice(separatorIndex + 1));
                }
              }
            } catch {
              // Ignore malformed links.
            }
          }

          return { yardNumber, laneName };
        };

        const candidates = rowSelectors.flatMap((selector) =>
          Array.from(document.querySelectorAll(selector)),
        );
        const rowElements = Array.from(new Set(candidates));

        const rows = rowElements
          .map((element) => {
            const text = normalize((element as HTMLElement).innerText ?? element.textContent);

            const links = Array.from(element.querySelectorAll('a'))
              .map((anchor) => (anchor as HTMLAnchorElement).href)
              .filter(Boolean);
            const images = Array.from(element.querySelectorAll('img'))
              .map((image) => image.getAttribute('src') || image.getAttribute('data-src') || '')
              .map((value) => normalize(value))
              .filter(Boolean);

            const linkMetadata = extractAuctionLinkMetadata(links);
            const yardFromAttributes =
              normalize(
                element.getAttribute('data-auction-id') || element.getAttribute('data-sale-id'),
              ) ||
              normalize(
                selectorText(element, ['[data-uname*="auction-id" i]', '[data-uname*="yard" i]']),
              );
            const laneFromAttributes =
              normalize(element.getAttribute('data-lane')) ||
              normalize(
                selectorText(element, [
                  '[data-bind*="Lane" i]',
                  '[data-uname*="lane" i]',
                  '[class*="lane" i]',
                  '.lane-name',
                ]),
              );

            const yardMatch = text.match(/(?:yard|auction\s*id|sale\s*id)\s*[:#]?\s*(\d{2,5})/i);
            const laneMatch = text.match(/\blane\s*[:#]?\s*([A-Za-z0-9-]+)/i);

            const yardNumber =
              yardFromAttributes || linkMetadata.yardNumber || normalize(yardMatch?.[1]);
            const laneName =
              laneFromAttributes || linkMetadata.laneName || normalize(laneMatch?.[1]);

            const saleName =
              selectorText(element, [
                '.event__name',
                '[data-uname*="branch" i]',
                '[class*="branch" i]',
                '[class*="yard" i]',
                '.location',
                '.branch-name',
              ]) || null;

            const condition = /live\s*right\s*now|join\s*auction|on\s*block|running\s*now/i.test(
              text,
            )
              ? 'Live Right Now'
              : /later\s*today|upcoming|starts\s*later|preview/i.test(text)
                ? 'Later Today'
                : null;

            const lotNumber = normalize(text.match(/(?:lot\s*#?\s*)(\d{6,})/i)?.[1]);
            const itemNumbers = normalize(
              text.match(/(\d+(?:\s*,\s*\d+)*)\s+items?/i)?.[1] ||
                text.match(/(?:item\s*(?:number|numbers)?)\s*[:#]?\s*([\d,\s-]+)/i)?.[1],
            );
            const saleTime = normalize(
              text.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?)\b/)?.[1],
            );
            const currentBid = normalize(text.match(/\$\s?[\d,]+(?:\.\d{2})?/)?.[0]);

            const primaryUrlFromLinks =
              links.find((link) => link.includes('/g2/auctions.html')) ||
              links.find((link) => link.includes('/g2/#/')) ||
              links.find((link) => link.includes('auctionDetails=')) ||
              links[0] ||
              null;

            const primaryUrl =
              primaryUrlFromLinks ||
              (yardNumber && laneName
                ? `https://g2auction.copart.com/g2/auctions.html?siteLanguage=en&appId=g2&auctionId=${encodeURIComponent(
                    yardNumber,
                  )}&lane=${encodeURIComponent(laneName)}`
                : null);

            const viewListUrlFromLinks =
              links.find((link) => link.includes('saleListResult')) || null;

            return {
              values: {
                'Lot #': lotNumber,
                Vehicle: '',
                Conditions: condition ?? '',
                Lane: laneName,
                'Yard number': yardNumber,
                Location: saleName ?? '',
                'Sale name': saleName ?? '',
                'Sale Time': saleTime,
                'Current Bid': currentBid,
                'Item Numbers': itemNumbers,
              } as Record<string, string>,
              primaryUrl,
              viewListUrl: viewListUrlFromLinks,
              imageUrl: images[0] || null,
            };
          })
          .filter(
            (row) =>
              Boolean(row.values['Lane']) ||
              Boolean(row.values['Yard number']) ||
              Boolean(row.values['Sale name']) ||
              Boolean(row.values['Item Numbers']),
          );

        const bodyText = normalize(document.body.innerText);
        const emptyMessage =
          rows.length === 0 &&
          (bodyText.includes('no auctions available') || bodyText.includes('no live auctions'))
            ? 'There are no auctions available at this time.'
            : null;

        return {
          key: pageTarget.key,
          label: pageTarget.label,
          url: location.href,
          headers: [
            'Sale name',
            'Yard number',
            'Lane',
            'Item Numbers',
            'Conditions',
            'Sale Time',
            'Current Bid',
          ],
          rows,
          rowCount: rows.length,
          emptyMessage,
        };
      }

      const tableCandidates = Array.from(document.querySelectorAll('table')).map((table) => {
        const headers = Array.from(table.querySelectorAll('th'))
          .map((th) => normalize(th.textContent))
          .filter(Boolean);
        const rowElements = Array.from(table.querySelectorAll('tr')).filter(
          (tr) => tr.querySelectorAll('td').length > 0,
        );
        const rows = rowElements.map((tr) => {
          const cells = Array.from(tr.querySelectorAll('td')).map((td) =>
            normalize(td.textContent),
          );
          const rowLinks = Array.from(tr.querySelectorAll('a'))
            .map((anchor) => (anchor as HTMLAnchorElement).href)
            .filter(Boolean);
          const rowImages = Array.from(tr.querySelectorAll('img'))
            .map((image) => image.getAttribute('src') || image.getAttribute('data-src') || '')
            .map((value) => normalize(value))
            .filter(Boolean);
          const values: Record<string, string> = {};

          cells.forEach((cell, index) => {
            const header = headers[index] || `Column ${index + 1}`;
            values[header] = cell;
          });

          const joinLink =
            rowLinks.find((l) => l.includes('/auctionWidget/')) ||
            rowLinks.find((l) => l.includes('auctionDashboard'));
          const lotLink = rowLinks.find((l) => l.includes('/lot/'));
          const viewListUrl = rowLinks.find((l) => l.includes('saleListResult')) || null;

          return {
            values,
            primaryUrl: joinLink || lotLink || rowLinks[0] || null,
            viewListUrl,
            imageUrl: rowImages[0] || null,
          };
        });

        return {
          headers,
          rows,
        };
      });

      const bestTable = (() => {
        if (pageTarget.key === 'todays-auctions') {
          const auctionTables = tableCandidates.filter(
            (t) => t.headers.length >= 4 && t.headers.some((h) => /^sale time$/i.test(h)),
          );
          if (auctionTables.length > 0) {
            return {
              headers: auctionTables[0].headers,
              rows: auctionTables.flatMap((t) => t.rows),
            };
          }
        }
        return tableCandidates.sort((left, right) => {
          if (right.rows.length !== left.rows.length) {
            return right.rows.length - left.rows.length;
          }
          return right.headers.length - left.headers.length;
        })[0];
      })();

      // Fallback: extract auction lane cards/sections when no table rows are found.
      // Copart's Today's Auctions page renders lanes as card/div-based layouts.
      let cardRows: Array<{
        values: Record<string, string>;
        primaryUrl: string | null;
        imageUrl: string | null;
      }> = [];
      let cardHeaders: string[] = [];

      const isInvalidTable =
        !bestTable ||
        bestTable.rows.length === 0 ||
        !bestTable.headers.some((h: string) => /lot|lane/i.test(h));

      if (isInvalidTable && pageTarget.key === 'todays-auctions') {
        // Strategy 1: Look for auction lane sections with structured data
        const laneSelectors = [
          '[data-uname="todaysAuctionLaneContent"]',
          '[data-uname="auctionLaneRow"]',
          '.auction-lane-row',
          '.lane-content-row',
          '.auction-row',
          '.lot-row',
          '[class*="auction"][class*="lane"]',
          '[class*="auction"][class*="row"]',
          '[class*="lane"][class*="item"]',
        ];

        let laneElements: Element[] = [];
        for (const selector of laneSelectors) {
          laneElements = Array.from(document.querySelectorAll(selector));
          if (laneElements.length > 0) break;
        }

        // Strategy 2: Look for card-like containers with lot numbers or vehicle info
        if (laneElements.length === 0) {
          const allLinks = Array.from(document.querySelectorAll('a[href*="/lot/"]'));
          const cardContainers = new Set<Element>();
          for (const link of allLinks) {
            // Walk up to find a meaningful card container
            let el: Element | null = link;
            for (let i = 0; i < 5 && el; i++) {
              el = el.parentElement;
              if (el && el.children.length >= 2 && el.getBoundingClientRect().height > 30) {
                cardContainers.add(el);
                break;
              }
            }
          }
          laneElements = Array.from(cardContainers);
        }

        // Strategy 3: Generic section-based extraction – look for repeating sibling
        // elements that contain lot-like data (lot numbers, bid amounts, vehicle text).
        if (laneElements.length === 0) {
          const candidates: Element[] = [];
          const containers = document.querySelectorAll('div, section, ul');
          for (const container of Array.from(containers)) {
            const children = Array.from(container.children);
            if (children.length >= 2 && children.length <= 200) {
              const withLotInfo = children.filter((child) => {
                const text = (child.textContent || '').toLowerCase();
                return (
                  /lot\s*#?\s*\d{5,}/.test(text) ||
                  /\$[\d,]+/.test(text) ||
                  /(lane|auction|bid|join)/i.test(text)
                );
              });
              if (withLotInfo.length >= 2) {
                candidates.push(...withLotInfo);
                break;
              }
            }
          }
          laneElements = candidates;
        }

        if (laneElements.length > 0) {
          cardHeaders = [
            'Lot #',
            'Vehicle',
            'Conditions',
            'Lane',
            'Location',
            'Sale Time',
            'Current Bid',
          ];

          cardRows = laneElements
            .map((element) => {
              const text = normalize(element.textContent);
              const links = Array.from(element.querySelectorAll('a'))
                .map((a) => (a as HTMLAnchorElement).href)
                .filter(Boolean);
              const images = Array.from(element.querySelectorAll('img'))
                .map((img) => img.getAttribute('src') || img.getAttribute('data-src') || '')
                .map((v) => normalize(v))
                .filter(Boolean);
              const joinLink =
                links.find((l) => l.includes('/auctionWidget/')) ||
                links.find((l) => l.includes('auctionDashboard'));
              const lotLink = links.find((l) => l.includes('/lot/')) || links[0] || null;
              const viewListUrl = links.find((l) => l.includes('saleListResult')) || null;

              // Extract lot number from link or text
              const lotFromLink = lotLink?.match(/\/lot\/(\d+)/)?.[1];
              const lotFromText = text.match(/(?:lot\s*#?\s*)(\d{5,})/i)?.[1];
              const lotNumber = lotFromLink || lotFromText || '';

              // Extract bid amount
              const bidMatch = text.match(/\$[\d,]+(?:\.\d{2})?/);
              const currentBid = bidMatch ? bidMatch[0] : '';

              // Detect auction state keywords
              const lowerText = text.toLowerCase();
              let condition = '';
              if (
                /live\s*(right)?\s*now|join\s*auction|bid\s*now|running\s*now|on\s*block/i.test(
                  lowerText,
                )
              ) {
                condition = 'Live Right Now';
              } else if (/later\s*today|upcoming|starts\s*later|preview/i.test(lowerText)) {
                condition = 'Later Today';
              }

              // Extract lane number
              const laneMatch = text.match(/lane\s*[:#]?\s*(\w+)/i);
              const lane = laneMatch ? laneMatch[1] : '';

              // Extract time
              const timeMatch = text.match(
                /\b(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?)\b/,
              );
              const saleTime = timeMatch ? timeMatch[1] : '';

              // Extract location (city, ST pattern)
              const locationMatch = text.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+)*,\s*[A-Z]{2})/);
              const location = locationMatch ? locationMatch[1] : '';

              // Remaining text as vehicle description (strip extracted parts)
              const vehicle = text
                .replace(/lot\s*#?\s*\d+/gi, '')
                .replace(/\$[\d,]+(?:\.\d{2})?/g, '')
                .replace(/lane\s*[:#]?\s*\w+/gi, '')
                .replace(
                  /live\s*(right)?\s*now|join\s*auction|bid\s*now|running\s*now|on\s*block/gi,
                  '',
                )
                .replace(/later\s*today|upcoming|starts\s*later|preview/gi, '')
                .replace(/\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?(?:\s*[A-Z]{2,4})?/g, '')
                .replace(/\s{2,}/g, ' ')
                .trim()
                .slice(0, 120);

              return {
                values: {
                  'Lot #': lotNumber,
                  Vehicle: vehicle,
                  Conditions: condition,
                  Lane: lane,
                  Location: location,
                  'Sale Time': saleTime,
                  'Current Bid': currentBid,
                },
                primaryUrl: joinLink || lotLink,
                viewListUrl,
                imageUrl: images[0] || null,
              };
            })
            .filter((row) => Boolean(row.values['Lot #']) || Boolean(row.values['Lane']));
        }
      }

      const finalRows = cardRows.length > 0 ? cardRows : (bestTable?.rows ?? []);
      const finalHeaders = cardHeaders.length > 0 ? cardHeaders : (bestTable?.headers ?? []);

      const bodyText = normalize(document.body.innerText);
      const showingMatch = bodyText.match(/Showing\s+(\d+)\s+to\s+(\d+)\s+of\s+(\d+)\s+entries/i);
      const noAuctionsAvailable =
        bodyText.includes('There are no auctions available at this time.') &&
        finalRows.length === 0;
      const emptyMessage = noAuctionsAvailable
        ? 'There are no auctions available at this time.'
        : finalRows.length
          ? null
          : null;

      return {
        key: pageTarget.key,
        label: pageTarget.label,
        url: location.href,
        headers: finalHeaders,
        rows: noAuctionsAvailable ? [] : finalRows,
        rowCount: noAuctionsAvailable
          ? 0
          : showingMatch
            ? Number(showingMatch[3])
            : finalRows.length,
        emptyMessage,
      };
    }, target);
  }

  private normalizePageSnapshots(pageSnapshots: CopartPageSnapshot[]): CopartPageSnapshot[] {
    return pageSnapshots.map((snapshot) => ({
      ...snapshot,
      rows: snapshot.rows.map((row) => ({
        ...row,
        normalized: this.normalizeCopartRow(snapshot.key, row),
      })),
    }));
  }

  private async enrichPageSnapshotsWithLotDetails(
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

            const sourceUrl = this.buildCopartLotUrl(lotNumber);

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
          await this.safeGoto(detailPage, target.sourceUrl, {
            waitUntil: 'domcontentloaded',
            timeout: 60000,
          });
          await randomDelay(1200, 2200);

          const detail = await this.extractCopartLotDetail(detailPage, target.lotNumber);

          detailsByLotNumber.set(target.lotNumber, detail);
          break;
        } catch (error) {
          if (attempt < 2 && this.isRecoverablePageNavigationError(error)) {
            const viewport =
              typeof detailPage?.viewport === 'function' ? detailPage.viewport() : null;

            this.logger.warn(
              `Recovering Copart lot-detail page after navigation failure for ${target.sourceUrl}: ${error instanceof Error ? error.message : error}`,
            );

            detailPage = await this.createConfiguredPage(detailPage.browser(), {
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

        const fallbackSaleTitle = this.buildCopartSaleTitle({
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
              snapshot.key === 'sale-list' && detail.vin
                ? detail.vin
                : (row.normalized?.vin ?? null),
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

  private normalizeCopartRow(
    pageKey: string,
    row: CopartPageRow,
  ): Record<string, string | number | string[] | null> {
    const values = row.values;

    if (pageKey === 'my-bids') {
      const bidStatusText = values['Bid status/Current bid'] ?? '';
      const myMaxBidText = values['My max bid'] ?? '';
      return {
        lotNumber: this.parseLotNumber(values['Lot #']),
        year: this.parseInteger(values['Year']),
        make: values['Make'] ?? null,
        model: values['Model'] ?? null,
        location: values['Location'] ?? null,
        auctionDate: this.parseDate(values['Sale date']),
        odometer: values['Odometer'] ?? null,
        titleCode: values['Title code'] ?? null,
        damage: values['Damage'] ?? null,
        estimatedValue: this.parseCurrency(values['Est. Retail value']),
        currentBid: this.parseCurrency(bidStatusText),
        bidStatus: this.mapBidStatus(bidStatusText),
        myMaxBid: this.parseCurrency(myMaxBidText),
        sourceUrl: row.primaryUrl,
        imageUrl: row.imageUrl ?? null,
        description: this.buildVehicleDescription({
          location: values['Location'],
          titleCode: values['Title code'],
          damage: values['Damage'],
          bidStatus: bidStatusText,
        }),
      };
    }

    if (pageKey === 'lots-won') {
      const paymentText = values['Invoice Amount/Payment Status'] ?? '';
      return {
        lotNumber: this.parseLotNumber(values['Lot #']),
        year: this.parseInteger(values['Year']),
        make: values['Make'] ?? null,
        model: values['Model'] ?? null,
        location: values['Location'] ?? null,
        vin: values['VIN'] ?? null,
        auctionDate: this.parseDate(values['Sale Date']),
        titleCode: values['Doc Type'] ?? null,
        damage: values['Damage'] ?? null,
        invoiceAmount: this.parseCurrency(paymentText),
        paymentStatus: this.parsePaymentStatus(paymentText),
        sourceUrl: row.primaryUrl,
        imageUrl: row.imageUrl ?? null,
        description: this.buildVehicleDescription({
          location: values['Location'],
          titleCode: values['Doc Type'],
          damage: values['Damage'],
          paymentStatus: paymentText,
        }),
      };
    }

    if (pageKey === 'todays-auctions') {
      const combinedText = Object.values(values).join(' | ');
      const condition = values['Conditions'] ?? values['Condition'] ?? values['Status'] ?? null;
      const lane = values['Lane'] ?? values['Auction Lane'] ?? null;
      const yardNumber = values['Yard number'] ?? values['Yard Number'] ?? values['Yard'] ?? null;
      const location = values['Location'] ?? values['Yard'] ?? values['Sale name'] ?? null;
      const label = this.buildTodaysAuctionLabel(values);

      const stableHash = Buffer.from(combinedText)
        .toString('base64')
        .replace(/[^a-zA-Z0-9]/g, '')
        .substring(0, 10)
        .toLowerCase();

      return {
        lotNumber: this.parseLotNumber(
          values['Lot #'] ??
            values['Lot'] ??
            values['Item #'] ??
            values['Item'] ??
            values['Item Numbers'] ??
            values['Items'] ??
            combinedText,
        ),
        label,
        itemNumbers:
          values['Item #'] ?? values['Item'] ?? values['Item Numbers'] ?? values['Items'] ?? null,
        condition,
        lane,
        yardNumber,
        location,
        auctionDate: this.parseDate(
          values['Sale Date'] ??
            values['Auction Date'] ??
            values['Sale Time'] ??
            values['Sale time'] ??
            values['Time'],
        ),
        rawSaleTime:
          values['Sale time'] ??
          values['Sale Time'] ??
          values['Sale Date'] ??
          values['Auction Date'] ??
          values['Time'] ??
          null,
        saleName: values['Sale name'] ?? values['Location'] ?? values['Yard'] ?? null,
        region: values['Region'] ?? null,
        saleType: values['Sale type'] ?? null,
        saleHighlights: values['Sale highlights'] ?? null,
        currentBid: this.parseCurrency(
          values['Current Bid'] ?? values['Current bid'] ?? values['Bid'] ?? combinedText,
        ),
        sourceUrl: row.primaryUrl,
        viewListUrl: row.viewListUrl ?? null,
        imageUrl: row.imageUrl ?? null,
        auctionState: this.determineTodaysAuctionState(
          [condition, lane, combinedText].filter(Boolean).join(' | '),
        ),
      };
    }

    if (pageKey === 'sale-list') {
      const lotSource =
        values['Lot #'] ?? values['Lot'] ?? values['Item #'] ?? row.primaryUrl ?? '';
      const location = values['Location'] ?? values['Lot Info'] ?? values['Lot'] ?? null;
      const saleInfo = values['Sale Info'] ?? values['Sale Date'] ?? null;

      return {
        lotNumber: this.parseLotNumber(lotSource),
        year: this.parseInteger(values['Year']),
        make: values['Make'] ?? null,
        model: values['Model'] ?? null,
        location,
        auctionDate: this.parseDate(saleInfo ?? undefined),
        odometer: values['Odometer'] ?? null,
        titleCode: values['Title'] ?? values['Title Type'] ?? null,
        damage:
          values['Damage'] ??
          values['Primary Damage'] ??
          values['Condition'] ??
          values['Conditions'] ??
          null,
        estimatedValue: this.parseCurrency(values['Est. Retail Value'] ?? values['Retail Value']),
        currentBid: this.parseCurrency(values['Current Bid']),
        sourceUrl: row.primaryUrl,
        imageUrl: row.imageUrl ?? null,
        description: this.buildVehicleDescription({
          location,
          titleCode: values['Title'] ?? values['Title Type'],
          damage:
            values['Damage'] ??
            values['Primary Damage'] ??
            values['Condition'] ??
            values['Conditions'],
          bidStatus: saleInfo ?? undefined,
        }),
      };
    }

    return {};
  }

  private parseLotNumber(value: string | undefined): string | null {
    if (!value) {
      return null;
    }

    const match = value.match(/(\d{6,})/);
    return match?.[1] ?? null;
  }

  private buildTodaysAuctionLabel(values: Record<string, string>): string | null {
    const year = values['Year'];
    const make = values['Make'];
    const model = values['Model'];
    const directLabel =
      values['Vehicle'] ?? values['Description'] ?? values['Sale Title'] ?? values['Title'];

    const joinedVehicleLabel = [year, make, model]
      .filter((value): value is string => Boolean(value && value.trim()))
      .map((value) => value.trim())
      .join(' ');

    return joinedVehicleLabel || directLabel || null;
  }

  private determineTodaysAuctionState(value: string): 'live-now' | 'later-today' | 'unknown' {
    const normalized = value.toLowerCase();

    if (!normalized) {
      return 'unknown';
    }

    if (
      normalized.includes('live right now') ||
      normalized.includes('in progress') ||
      normalized.includes('live now') ||
      normalized.includes('join auction') ||
      normalized.includes('running now') ||
      normalized.includes('on block')
    ) {
      return 'live-now';
    }

    if (
      normalized.includes('later today') ||
      normalized.includes('upcoming') ||
      normalized.includes('waiting') ||
      normalized.includes('starts later') ||
      normalized.includes('today at') ||
      normalized.includes('preview') ||
      normalized.includes('later') ||
      normalized.includes('bid now') ||
      normalized.includes('schedule') ||
      normalized.includes('scheduled') ||
      normalized.includes('today') ||
      normalized.includes('am') ||
      normalized.includes('pm') ||
      /\b\d{1,2}:\d{2}\b/.test(normalized) ||
      /\b(?:est|cst|mst|pst|edt|cdt|mdt|pdt|gmt|utc)\b/.test(normalized)
    ) {
      return 'later-today';
    }

    return 'unknown';
  }

  private parseCurrency(value: string | undefined): number | null {
    if (!value) {
      return null;
    }

    const match = value.match(/\$\s?([\d,]+(?:\.\d{1,2})?)/);
    if (!match) {
      return null;
    }

    return Number.parseFloat(match[1].replace(/,/g, ''));
  }

  private parseInteger(value: string | undefined): number | null {
    if (!value) {
      return null;
    }

    const match = value.match(/\d+/);
    return match ? Number.parseInt(match[0], 10) : null;
  }

  private parseDate(value: string | undefined): string | null {
    if (!value || value.toLowerCase() === 'future') {
      return null;
    }

    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }

  private mapBidStatus(value: string | undefined): BidStatus {
    const normalized = (value ?? '').toLowerCase();

    if (normalized.includes('outbid')) {
      return BidStatus.outbid;
    }

    if (normalized.includes('won')) {
      return BidStatus.won;
    }

    if (normalized.includes('lost')) {
      return BidStatus.lost;
    }

    if (normalized.includes('winning') || normalized.includes('current bid')) {
      return BidStatus.submitted;
    }

    return BidStatus.pending;
  }

  private parsePaymentStatus(value: string | undefined): string | null {
    if (!value) {
      return null;
    }

    const normalized = value.replace(/\$\s?[\d,]+(?:\.\d{1,2})?/g, '').trim();
    return normalized || null;
  }

  private buildVehicleDescription(parts: {
    location?: string;
    titleCode?: string;
    damage?: string;
    bidStatus?: string;
    paymentStatus?: string;
  }): string | null {
    const segments = [
      parts.location ? `Location: ${parts.location}` : null,
      parts.titleCode ? `Title: ${parts.titleCode}` : null,
      parts.damage ? `Damage: ${parts.damage}` : null,
      parts.bidStatus ? `Bid: ${parts.bidStatus}` : null,
      parts.paymentStatus ? `Payment: ${parts.paymentStatus}` : null,
    ].filter(Boolean);

    return segments.length > 0 ? segments.join(' | ') : null;
  }

  private buildCopartSaleTitle(parts: {
    year?: number | null;
    make?: string | null;
    model?: string | null;
    auctionDate?: string | null;
    location?: string | null;
  }): string | null {
    const vehicleName = [parts.year, parts.make, parts.model]
      .filter(
        (value): value is string | number =>
          value !== null && value !== undefined && String(value).trim().length > 0,
      )
      .map((value) => String(value).trim())
      .join(' ');
    const formattedAuctionDate = parts.auctionDate
      ? this.formatCopartSaleDate(parts.auctionDate)
      : null;
    const detailParts = [
      formattedAuctionDate ? `Sale ${formattedAuctionDate}` : null,
      parts.location?.trim(),
    ].filter((value): value is string => Boolean(value));

    if (!vehicleName && detailParts.length === 0) {
      return null;
    }

    if (detailParts.length === 0) {
      return vehicleName;
    }

    if (!vehicleName) {
      return detailParts.join(' | ');
    }

    return `${vehicleName} | ${detailParts.join(' | ')}`;
  }

  private formatCopartSaleDate(value: string): string {
    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
      return value.trim();
    }

    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
  }

  private buildCopartLotUrl(lotNumber: string): string {
    return `https://www.copart.com/lot/${lotNumber}`;
  }

  private async syncCopartSnapshots(
    dealerId: string,
    auctionAccountId: string,
    pageSnapshots: CopartPageSnapshot[],
  ): Promise<CopartSyncSummary> {
    const warnings: string[] = [];
    const assignments = await this.ensureSyncAssignments(dealerId);
    let vehiclesCreated = 0;
    let vehiclesUpdated = 0;
    let bidsCreated = 0;
    let bidsSkipped = 0;
    let skippedRows = 0;
    const seenLotsByPage = new Map<string, Set<string>>();
    const seenPageKeysByLot = new Map<string, Set<string>>();
    let duplicateRowsWithinPage = 0;
    let overlappingRowsAcrossPages = 0;
    const duplicateLotsWithinPage = new Set<string>();
    const overlappingLotsAcrossPages = new Set<string>();

    const syncableRows = pageSnapshots.flatMap((snapshot) =>
      snapshot.rows.map((row) => ({ pageKey: snapshot.key, row })),
    );

    for (const entry of syncableRows) {
      const normalized = entry.row.normalized ?? {};
      const lotNumber = typeof normalized.lotNumber === 'string' ? normalized.lotNumber : null;

      if (!lotNumber) {
        skippedRows += 1;
        continue;
      }

      const pageLots = seenLotsByPage.get(entry.pageKey) ?? new Set<string>();
      if (pageLots.has(lotNumber)) {
        duplicateRowsWithinPage += 1;
        duplicateLotsWithinPage.add(lotNumber);
      } else {
        pageLots.add(lotNumber);
        seenLotsByPage.set(entry.pageKey, pageLots);
      }

      const pageKeysForLot = seenPageKeysByLot.get(lotNumber) ?? new Set<string>();
      if (!pageKeysForLot.has(entry.pageKey) && pageKeysForLot.size > 0) {
        overlappingRowsAcrossPages += 1;
        overlappingLotsAcrossPages.add(lotNumber);
      }
      pageKeysForLot.add(entry.pageKey);
      seenPageKeysByLot.set(lotNumber, pageKeysForLot);

      const vehicleStatus =
        entry.pageKey === 'lots-won' ? VehicleStatus.won : VehicleStatus.bidding;
      const existingVehicle = await this.prisma.vehicle.findFirst({
        where: {
          dealerId,
          lotNumber,
        },
      });

      const vehicle = existingVehicle
        ? await this.prisma.vehicle.update({
            where: { id: existingVehicle.id },
            data: {
              auctionAccountId,
              status: vehicleStatus,
              platform: 'copart',
              year: typeof normalized.year === 'number' ? normalized.year : existingVehicle.year,
              make: typeof normalized.make === 'string' ? normalized.make : existingVehicle.make,
              model:
                typeof normalized.model === 'string' ? normalized.model : existingVehicle.model,
              vin: typeof normalized.vin === 'string' ? normalized.vin : existingVehicle.vin,
              location:
                typeof normalized.location === 'string'
                  ? normalized.location
                  : existingVehicle.location,
              titleCode:
                typeof normalized.titleCode === 'string'
                  ? normalized.titleCode
                  : existingVehicle.titleCode,
              damage:
                typeof normalized.damage === 'string' ? normalized.damage : existingVehicle.damage,
              odometer:
                typeof normalized.odometer === 'string'
                  ? normalized.odometer
                  : existingVehicle.odometer,
              estimatedValue:
                typeof normalized.estimatedValue === 'number'
                  ? normalized.estimatedValue
                  : existingVehicle.estimatedValue,
              auctionDate:
                typeof normalized.auctionDate === 'string'
                  ? new Date(normalized.auctionDate)
                  : existingVehicle.auctionDate,
              description:
                typeof normalized.description === 'string'
                  ? normalized.description
                  : existingVehicle.description,
              sourceUrl:
                typeof normalized.sourceUrl === 'string'
                  ? normalized.sourceUrl
                  : existingVehicle.sourceUrl,
              imageUrl:
                typeof normalized.imageUrl === 'string'
                  ? normalized.imageUrl
                  : existingVehicle.imageUrl,
              imageUrls: Array.isArray(normalized.imageUrls)
                ? normalized.imageUrls.filter((value): value is string => typeof value === 'string')
                : existingVehicle.imageUrls,
              sellerName:
                typeof normalized.sellerName === 'string'
                  ? normalized.sellerName
                  : existingVehicle.sellerName,
              saleTitle:
                typeof normalized.saleTitle === 'string'
                  ? normalized.saleTitle
                  : existingVehicle.saleTitle,
              sellerHighlights: Array.isArray(normalized.sellerHighlights)
                ? normalized.sellerHighlights.filter(
                    (value): value is string => typeof value === 'string',
                  )
                : existingVehicle.sellerHighlights,
            },
          })
        : await this.prisma.vehicle.create({
            data: {
              dealerId,
              auctionAccountId,
              brokerId: assignments.brokerId,
              customerId: assignments.customerId,
              lotNumber,
              platform: 'copart',
              status: vehicleStatus,
              year: typeof normalized.year === 'number' ? normalized.year : null,
              make: typeof normalized.make === 'string' ? normalized.make : null,
              model: typeof normalized.model === 'string' ? normalized.model : null,
              vin: typeof normalized.vin === 'string' ? normalized.vin : null,
              location: typeof normalized.location === 'string' ? normalized.location : null,
              titleCode: typeof normalized.titleCode === 'string' ? normalized.titleCode : null,
              damage: typeof normalized.damage === 'string' ? normalized.damage : null,
              odometer: typeof normalized.odometer === 'string' ? normalized.odometer : null,
              estimatedValue:
                typeof normalized.estimatedValue === 'number' ? normalized.estimatedValue : null,
              auctionDate:
                typeof normalized.auctionDate === 'string'
                  ? new Date(normalized.auctionDate)
                  : null,
              description:
                typeof normalized.description === 'string' ? normalized.description : null,
              sourceUrl: typeof normalized.sourceUrl === 'string' ? normalized.sourceUrl : null,
              imageUrl: typeof normalized.imageUrl === 'string' ? normalized.imageUrl : null,
              imageUrls: Array.isArray(normalized.imageUrls)
                ? normalized.imageUrls.filter((value): value is string => typeof value === 'string')
                : [],
              sellerName: typeof normalized.sellerName === 'string' ? normalized.sellerName : null,
              saleTitle: typeof normalized.saleTitle === 'string' ? normalized.saleTitle : null,
              sellerHighlights: Array.isArray(normalized.sellerHighlights)
                ? normalized.sellerHighlights.filter(
                    (value): value is string => typeof value === 'string',
                  )
                : [],
            },
          });

      if (existingVehicle) {
        vehiclesUpdated += 1;
      } else {
        vehiclesCreated += 1;
      }

      const amount =
        typeof normalized.currentBid === 'number'
          ? normalized.currentBid
          : typeof normalized.invoiceAmount === 'number'
            ? normalized.invoiceAmount
            : typeof normalized.myMaxBid === 'number'
              ? normalized.myMaxBid
              : null;

      if (amount === null) {
        bidsSkipped += 1;
        warnings.push(`Skipped bid sync for lot ${lotNumber} because no amount was available.`);
        continue;
      }

      const status =
        entry.pageKey === 'lots-won'
          ? BidStatus.won
          : this.mapBidStatus(
              typeof normalized.bidStatus === 'string' ? normalized.bidStatus : undefined,
            );

      const existingBid = await this.prisma.bid.findFirst({
        where: {
          vehicleId: vehicle.id,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });

      if (existingBid && Number(existingBid.amount) === amount && existingBid.status === status) {
        bidsSkipped += 1;
        continue;
      }

      if (existingBid) {
        await this.prisma.bid.update({
          where: { id: existingBid.id },
          data: {
            amount: new Prisma.Decimal(amount),
            status,
            auctionAccountId,
          },
        });
        await this.maybeNotifyBrokerAboutSyncedBid({
          bidId: existingBid.id,
          brokerId: existingBid.brokerId,
          vehicleId: vehicle.id,
          lotNumber,
          amount,
          status,
        });
        bidsSkipped += 1;
        continue;
      }

      const createdBid = await this.prisma.bid.create({
        data: {
          vehicleId: vehicle.id,
          brokerId: assignments.brokerId,
          customerId: assignments.customerId,
          amount: new Prisma.Decimal(amount),
          status,
          source: BidSource.sync,
          auctionAccountId,
        },
      });
      await this.maybeNotifyBrokerAboutSyncedBid({
        bidId: createdBid.id,
        brokerId: assignments.brokerId,
        vehicleId: vehicle.id,
        lotNumber,
        amount,
        status,
      });
      bidsCreated += 1;
    }

    this.logger.log(
      `Copart sync persistence summary for ${auctionAccountId}: ${JSON.stringify({
        rows: syncableRows.length,
        skippedRows,
        duplicateRowsWithinPage,
        duplicateLotsWithinPage: Array.from(duplicateLotsWithinPage).slice(0, 10),
        overlappingRowsAcrossPages,
        overlappingLotsAcrossPages: Array.from(overlappingLotsAcrossPages).slice(0, 10),
        vehiclesCreated,
        vehiclesUpdated,
        bidsCreated,
        bidsSkipped,
      })}`,
    );

    return {
      synced: true,
      dealerId,
      brokerId: assignments.brokerId,
      customerId: assignments.customerId,
      brokerCode: assignments.brokerCode,
      customerCode: assignments.customerCode,
      vehiclesCreated,
      vehiclesUpdated,
      bidsCreated,
      bidsSkipped,
      skippedRows,
      warnings: Array.from(new Set(warnings)).slice(0, 10),
    };
  }

  private async maybeNotifyBrokerAboutSyncedBid(params: {
    bidId: string;
    brokerId: string;
    vehicleId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
  }) {
    const notifiableStatuses: BidStatus[] = [BidStatus.outbid, BidStatus.won, BidStatus.lost];

    if (!notifiableStatuses.includes(params.status)) {
      return;
    }

    await this.notificationsService.createBidStatusAlertForBrokerId({
      brokerId: params.brokerId,
      vehicleId: params.vehicleId,
      bidId: params.bidId,
      lotNumber: params.lotNumber,
      amount: params.amount,
      status: params.status,
      source: 'copart',
    });
  }

  private async ensureSyncAssignments(dealerId: string): Promise<{
    brokerId: string;
    customerId: string;
    customerIds: string[];
    brokerCode: string | null;
    customerCode: string | null;
  }> {
    const existingBrokers = await this.prisma.broker.findMany({
      where: { dealerId },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    const existingCustomers = await this.prisma.customer.findMany({
      where: { dealerId },
      include: {
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const existingBroker =
      existingBrokers.find((broker) =>
        this.isSyncBrokerProfile(broker.user.name, broker.user.email),
      ) ?? null;

    const broker = existingBroker ?? (await this.createSyncBroker(dealerId));
    const existingCustomer =
      existingCustomers.find((customer) =>
        this.isSyncCustomerProfile(customer.user.name, customer.user.email),
      ) ?? null;

    const customer = existingCustomer ?? (await this.createSyncCustomer(dealerId));
    const legacySyncCustomerIds = existingCustomers
      .filter(
        (entry) =>
          entry.id !== customer.id && this.isSyncCustomerProfile(entry.user.name, entry.user.email),
      )
      .map((entry) => entry.id);

    return {
      brokerId: broker.id,
      customerId: customer.id,
      customerIds: [customer.id, ...legacySyncCustomerIds],
      brokerCode: broker.brokerCode,
      customerCode: customer.customerCode,
    };
  }

  private isSyncBrokerProfile(name: string, email: string): boolean {
    return name === 'Copart Sync Broker' || email.startsWith('copart.sync.broker+');
  }

  private isSyncCustomerProfile(name: string, email: string): boolean {
    return name === 'Copart Sync Customer' || email.startsWith('copart.sync.customer+');
  }

  private async createSyncBroker(dealerId: string) {
    const suffix = dealerId.slice(0, 8);
    const password = await bcrypt.hash(`CopartSync-${dealerId}`, 10);

    return this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          name: 'Copart Sync Broker',
          email: `copart.sync.broker+${suffix}@jxbidding.local`,
          password,
          role: Role.BROKER,
        },
      });

      return transaction.broker.create({
        data: {
          dealerId,
          userId: user.id,
          brokerCode: await this.generateUniqueBrokerCode(),
        },
      });
    });
  }

  private async createSyncCustomer(dealerId: string) {
    const suffix = dealerId.slice(0, 8);
    const password = await bcrypt.hash(`CopartSync-${dealerId}`, 10);

    return this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          name: 'Copart Sync Customer',
          email: `copart.sync.customer+${suffix}@jxbidding.local`,
          password,
          role: Role.CUSTOMER,
        },
      });

      return transaction.customer.create({
        data: {
          dealerId,
          userId: user.id,
          customerCode: await this.generateUniqueCustomerCode(),
        },
      });
    });
  }

  private async generateUniqueBrokerCode(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const brokerCode = Math.floor(10000000 + Math.random() * 90000000).toString();
      const existing = await this.prisma.broker.findUnique({ where: { brokerCode } });
      if (!existing) {
        return brokerCode;
      }
    }

    throw new Error('Unable to allocate broker sync code');
  }

  private async generateUniqueCustomerCode(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const customerCode = Math.floor(10000000 + Math.random() * 90000000).toString();
      const existing = await this.prisma.customer.findUnique({ where: { customerCode } });
      if (!existing) {
        return customerCode;
      }
    }

    throw new Error('Unable to allocate customer sync code');
  }
}
