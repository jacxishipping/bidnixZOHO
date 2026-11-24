import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AccessGrantStatus,
  AuctionAccount,
  AuctionAccountSetupStatus,
  AuctionAccountStatus,
  Prisma,
} from '@prisma/client';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { AuctionAccountQueryDto } from './dto/auction-account-query.dto';
import { CreateAuctionAccountDto } from './dto/create-auction-account.dto';
import { CreateAccessGrantDto } from './dto/create-access-grant.dto';
import { UpdateAuctionAccountDto } from './dto/update-auction-account.dto';

type PublicAuctionAccount = Omit<AuctionAccount, 'password' | 'email' | 'sessionPayload'> & {
  email: string;
  isDefault: boolean;
  dealer?: {
    id: string;
    name: string;
    owner: {
      id: string;
      name: string;
      email: string;
    };
  };
  accessGrants?: Array<{
    id: string;
    brokerId: string | null;
    customerId: string | null;
    status: AccessGrantStatus;
    canViewLiveBids: boolean;
    canPlacePreBids: boolean;
    canPlaceLiveBids: boolean;
    canViewInvoices: boolean;
    canViewPayments: boolean;
    hideAuctionCredentials: boolean;
    hideMaxBidFromCustomer: boolean;
    requireLogoutCode: boolean;
    createdAt: Date;
    broker: {
      id: string;
      brokerCode: string;
      user: { id: string; name: string; email: string };
    } | null;
    customer: {
      id: string;
      customerCode: string | null;
      user: { id: string; name: string; email: string };
    } | null;
  }>;
};

export type AuctionSessionCookie = {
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
  sameSite?:
    | 'Strict'
    | 'Lax'
    | 'None'
    | 'Default'
    | 'strict'
    | 'lax'
    | 'none'
    | 'no_restriction'
    | null;
};

export type AuctionSessionState = {
  savedAt: string;
  expiresAt: string;
  cookies: AuctionSessionCookie[];
  copartEmail?: string;
  linkedByUserId?: string;
  linkedByUserEmail?: string;
  linkedAt?: string;
};

export type AuctionAutomationAccount = {
  id: string;
  dealerId: string;
  platform: AuctionAccount['platform'];
  status: string;
  email: string;
  password: string;
};

export type CopartSelectorHit = {
  selector: string;
  value: string;
};

export type CopartDetectedModule = {
  key: string;
  label: string;
  url: string | null;
  available: boolean;
};

export type CopartDashboardCounter = {
  label: string;
  value: string;
  url: string | null;
};

export type CopartPageRow = {
  values: Record<string, string>;
  primaryUrl: string | null;
  imageUrl?: string | null;
  viewListUrl?: string | null;
  normalized?: Record<string, string | number | string[] | null>;
};

export type CopartPageSnapshot = {
  key: string;
  label: string;
  url: string;
  headers: string[];
  rows: CopartPageRow[];
  rowCount: number;
  emptyMessage: string | null;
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

export type CopartSyncSummary = {
  synced: boolean;
  dealerId: string;
  brokerId: string | null;
  customerId: string | null;
  brokerCode?: string | null;
  customerCode?: string | null;
  vehiclesCreated: number;
  vehiclesUpdated: number;
  bidsCreated: number;
  bidsSkipped: number;
  skippedRows: number;
  warnings: string[];
};

export type CopartBidDiagnosticEntry = {
  step: string;
  status: 'info' | 'success' | 'error';
  message: string;
  at: string;
};

export type CopartBidExecutionAudit = {
  lotNumber: string;
  vehicleId: string;
  amount: number;
  accepted: boolean;
  message: string;
  checkedAt: string;
  currentUrl: string;
  liveBidStatus: string | null;
  liveCurrentBid: number | null;
  liveMaxBid: number | null;
  diagnostics: CopartBidDiagnosticEntry[];
};

export type AuctionRunDetails = {
  platform: 'copart';
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  currentUrl: string;
  checkedAt: string;
  cookieExpiresAt: string | null;
  loginMode: 'cached' | 'fresh';
  accountName?: string | null;
  greeting?: string | null;
  selectorHits?: CopartSelectorHit[];
  modules?: CopartDetectedModule[];
  dashboardCounters?: CopartDashboardCounter[];
  visibleSections?: string[];
  pageSnapshots?: CopartPageSnapshot[];
  syncSummary?: CopartSyncSummary;
  lastBidExecution?: CopartBidExecutionAudit;
  linkedByUserId?: string;
  linkedByUserEmail?: string;
  auctionCalendar?: CopartAuctionCalendarResponse | null;
};

type LiveVehicleRecord = Prisma.VehicleGetPayload<{
  include: {
    bids: {
      orderBy: { createdAt: 'desc' };
      take: 1;
    };
  };
}>;

type CopartNormalizedRow = Record<string, string | number | string[] | null>;

export type CopartLiveLaneRow = {
  lotNumber: string;
  referenceLabel: string;
  vehicleId: string | null;
  label: string;
  auctionState: 'live-now' | 'later-today' | 'unknown';
  location: string | null;
  auctionDate: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  currentBid: number | null;
  myMaxBid: number | null;
  invoiceAmount: number | null;
  bidStatus: string | null;
  paymentStatus: string | null;
  status: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  damage: string | null;
  titleCode: string | null;
  saleTitle: string | null;
  laneName: string | null;
  yardNumber: string | null;
  condition: string | null;
  itemNumbers: string | null;
  sellerName: string | null;
  sellerHighlights: string[];
  estimatedValue: number | null;
  localStatus: string | null;
  latestTrackedBid: number | null;
  viewListUrl: string | null;
};

export type CopartLiveLane = {
  key: string;
  label: string;
  rowCount: number;
  emptyMessage: string | null;
  rows: CopartLiveLaneRow[];
};

export type CopartLiveFeedResponse = {
  accountId: string;
  dealerId: string;
  accountEmail: string;
  accountName: string | null;
  lastRunStatus: string | null;
  checkedAt: string | null;
  cookieExpiresAt: string | null;
  loginMode: AuctionRunDetails['loginMode'] | null;
  extractedData: string | null;
  dashboardCounters: CopartDashboardCounter[];
  lastBidExecution: CopartBidExecutionAudit | null;
  liveNowRows: CopartLiveLaneRow[];
  laterTodayRows: CopartLiveLaneRow[];
  lanes: CopartLiveLane[];
};

type AccountGrantVisibility = {
  canViewInvoices: boolean;
  canViewPayments: boolean;
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  canPlaceLiveBids: boolean;
};

@Injectable()
export class AuctionAccountsService {
  private readonly encryptionKey: Buffer;
  private readonly logger = new Logger(AuctionAccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: AppConfigService,
    private readonly redisCache: RedisCacheService,
    private readonly activityService: ActivityService,
  ) {
    const rawKey = this.configService.auctionCredentialsEncryptionKey;

    if (!rawKey) {
      throw new Error('AUCTION_CREDENTIALS_ENCRYPTION_KEY environment variable is required');
    }

    this.encryptionKey = createHash('sha256').update(rawKey).digest();
  }

  async create(dto: CreateAuctionAccountDto, actor: AuthUser): Promise<PublicAuctionAccount> {
    const normalizedEmail = this.normalizeEmail(dto.email);
    const dealerId = await this.resolveCreationDealerId(dto, actor);

    const created = await this.prisma.$transaction(async (tx) => {
      const dealer = await tx.dealer.findUnique({
        where: { id: dealerId },
        select: { id: true, defaultAuctionAccountId: true },
      });

      if (!dealer) {
        throw new BadRequestException('Dealer does not exist');
      }

      const existingAccount = await tx.auctionAccount.findFirst({
        where: {
          dealerId,
          platform: dto.platform,
          normalizedEmail,
          deletedAt: null,
        },
        select: { id: true },
      });

      if (existingAccount) {
        throw new BadRequestException('This auction account is already connected to the dealer');
      }

      const account = await tx.auctionAccount.create({
        data: {
          dealerId,
          platform: dto.platform,
          email: this.encrypt(normalizedEmail),
          normalizedEmail,
          password: this.encrypt(dto.password),
          status: dto.status ?? AuctionAccountStatus.active,
          setupStatus:
            dto.platform === 'copart'
              ? AuctionAccountSetupStatus.pending
              : AuctionAccountSetupStatus.succeeded,
          ...(dto.platform === 'copart' ? {} : { setupFinishedAt: new Date() }),
        },
      });

      const shouldBecomeDefault = !dealer.defaultAuctionAccountId;

      if (shouldBecomeDefault) {
        await tx.dealer.update({
          where: { id: dealer.id },
          data: { defaultAuctionAccountId: account.id },
        });
      }

      return { account, isDefault: shouldBecomeDefault };
    });

    return this.toPublic(created.account, created.isDefault);
  }

  private async resolveCreationDealerId(
    dto: CreateAuctionAccountDto,
    actor: AuthUser,
  ): Promise<string> {
    if (actor.role === Role.ADMIN) {
      if (!dto.dealerId) {
        throw new BadRequestException('dealerId is required');
      }

      return dto.dealerId;
    }

    if (actor.role !== Role.DEALER) {
      throw new ForbiddenException('Only admin and dealer users can create auction accounts');
    }

    const dealerIds = await this.resolveDealerIdsForActor(actor);

    if (dto.dealerId) {
      if (!dealerIds.includes(dto.dealerId)) {
        throw new ForbiddenException('Dealer can only create auction accounts for owned dealers');
      }

      return dto.dealerId;
    }

    if (dealerIds.length === 1) {
      return dealerIds[0];
    }

    if (dealerIds.length === 0) {
      throw new ForbiddenException('Dealer profile is not linked to an owned dealership');
    }

    throw new BadRequestException('dealerId is required when multiple dealerships are available');
  }

  async findAll(
    query: AuctionAccountQueryDto,
    actor: AuthUser,
  ): Promise<PaginatedResponse<PublicAuctionAccount>> {
    const { limit, offset } = normalizePagination(query);
    const dealerIds = await this.resolveDealerIdsForActor(actor);
    const activeGrantWhere: Prisma.AuctionAccountAccessGrantWhereInput = {
      status: AccessGrantStatus.active,
      ...(actor.role === Role.BROKER ? { broker: { userId: actor.id } } : {}),
      ...(actor.role === Role.CUSTOMER ? { customer: { userId: actor.id } } : {}),
    };
    const requiresOwnGrant = actor.role === Role.BROKER || actor.role === Role.CUSTOMER;

    const where: Prisma.AuctionAccountWhereInput = {
      dealerId: query.dealerId ? query.dealerId : { in: dealerIds },
      platform: query.platform,
      deletedAt: null,
      ...(requiresOwnGrant ? { accessGrants: { some: activeGrantWhere } } : {}),
    };

    const [accounts, total] = await Promise.all([
      this.prisma.auctionAccount.findMany({
        where,
        include: {
          dealer: {
            select: {
              defaultAuctionAccountId: true,
              id: true,
              name: true,
              owner: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
          accessGrants: {
            where: activeGrantWhere,
            select: {
              id: true,
              brokerId: true,
              customerId: true,
              status: true,
              canViewLiveBids: true,
              canPlacePreBids: true,
              canPlaceLiveBids: true,
              canViewInvoices: true,
              canViewPayments: true,
              hideAuctionCredentials: true,
              hideMaxBidFromCustomer: true,
              requireLogoutCode: true,
              createdAt: true,
              broker: {
                select: {
                  id: true,
                  brokerCode: true,
                  user: { select: { id: true, name: true, email: true } },
                },
              },
              customer: {
                select: {
                  id: true,
                  customerCode: true,
                  user: { select: { id: true, name: true, email: true } },
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.auctionAccount.count({ where }),
    ]);

    const visibleAccounts = accounts.map((account) => {
      try {
        const publicAccount = this.toPublic(
          account,
          account.dealer.defaultAuctionAccountId === account.id,
        );
        const ownGrant = requiresOwnGrant ? account.accessGrants[0] : undefined;

        if (ownGrant?.hideAuctionCredentials) {
          publicAccount.email = 'Hidden credentials';
        }

        if (requiresOwnGrant) {
          publicAccount.lastRunDetails = null;
          publicAccount.lastExtractedValue = null;
          publicAccount.lastSessionExpiresAt = null;
        }

        return {
          ...publicAccount,
          dealer: {
            id: account.dealer.id,
            name: account.dealer.name,
            owner: account.dealer.owner,
          },
          accessGrants: account.accessGrants,
        };
      } catch (error) {
        this.logger.warn(
          `Auction account ${account.id} has stored credentials that could not be decrypted: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        const { password, email, sessionPayload, ...rest } = account;
        return {
          ...rest,
          email: 'Unreadable credentials',
          isDefault: account.dealer.defaultAuctionAccountId === account.id,
          accessGrants: account.accessGrants,
        };
      }
    });

    return {
      data: visibleAccounts,
      total,
      limit,
      offset,
    };
  }

  async getCachedAuctionCalendar(
    accountId: string,
    actor: AuthUser,
  ): Promise<CopartAuctionCalendarResponse | null> {
    // Verify access via the automation account check first.
    const account = await this.getAccessibleAutomationAccount(accountId, actor);

    if (account.platform !== 'copart') {
      throw new BadRequestException('Auction calendar is only supported for Copart accounts');
    }

    // Fetch the full account record to access lastRunDetails (JSON blob).
    const fullAccount = await this.prisma.auctionAccount.findUnique({
      where: { id: accountId },
      select: { lastRunDetails: true },
    });

    const details = this.parseAuctionRunDetails(fullAccount?.lastRunDetails ?? null);
    return details?.auctionCalendar ?? null;
  }

  async getCopartLiveFeed(actor: AuthUser): Promise<CopartLiveFeedResponse> {
    const dealerIds = await this.resolveDealerIdsForActor(actor);

    if (dealerIds.length === 0) {
      throw new NotFoundException('No dealer scope found for this user');
    }

    const { account, visibility } = await this.resolveCopartAccountForActor(actor, dealerIds);

    if (!account) {
      // For brokers/customers, the account may exist but they lack an access grant
      if (actor.role === Role.BROKER || actor.role === Role.CUSTOMER) {
        const anyAccount = await this.prisma.auctionAccount.findFirst({
          where: { dealerId: { in: dealerIds }, platform: 'copart', deletedAt: null },
          select: { id: true },
        });

        if (anyAccount) {
          throw new ForbiddenException(
            'You do not have live-bid access to the Copart account. Ask your dealer to grant you access.',
          );
        }
      }

      throw new NotFoundException('No Copart account is connected for this workspace');
    }

    const details = this.parseAuctionRunDetails(account.lastRunDetails);
    const pageSnapshots = details?.pageSnapshots ?? [];
    const lotNumbers = Array.from(
      new Set(
        pageSnapshots.flatMap((snapshot) =>
          snapshot.rows
            .map((row) => {
              const normalized = this.getNormalizedRow(row);
              const lotNumber = normalized.lotNumber;
              return typeof lotNumber === 'string' ? lotNumber : null;
            })
            .filter((lotNumber): lotNumber is string => Boolean(lotNumber)),
        ),
      ),
    );

    const vehicles =
      lotNumbers.length > 0
        ? await this.prisma.vehicle.findMany({
            where: {
              dealerId: account.dealerId,
              auctionAccountId: account.id,
              lotNumber: { in: lotNumbers },
            },
            include: {
              bids: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          })
        : [];

    const vehiclesByLotNumber = new Map(
      vehicles.map((vehicle) => [vehicle.lotNumber, vehicle] as const),
    );

    const baseLanes = pageSnapshots.map((snapshot) => {
      const rows = snapshot.rows
        .map((row) => this.toCopartLiveRow(row, vehiclesByLotNumber, visibility))
        .filter((entry): entry is CopartLiveLaneRow => Boolean(entry));

      return {
        key: snapshot.key,
        label: snapshot.label,
        rowCount: rows.length,
        emptyMessage: rows.length > 0 ? null : snapshot.emptyMessage,
        rows,
      };
    });

    const lanes = this.expandLiveFeedLanes(baseLanes);
    const accountEmail = this.decrypt(account.email);

    return {
      accountId: account.id,
      dealerId: account.dealerId,
      accountEmail,
      accountName: details?.accountName ?? null,
      lastRunStatus: account.lastRunStatus,
      checkedAt: details?.checkedAt ?? account.lastRunAt?.toISOString() ?? null,
      cookieExpiresAt:
        details?.cookieExpiresAt ?? account.lastSessionExpiresAt?.toISOString() ?? null,
      loginMode: details?.loginMode ?? null,
      extractedData: details?.extractedData ?? account.lastExtractedValue ?? null,
      dashboardCounters: details?.dashboardCounters ?? [],
      lastBidExecution: details?.lastBidExecution ?? null,
      liveNowRows: this.getLiveNowRows(lanes),
      laterTodayRows: this.getLaterTodayRows(lanes),
      lanes,
    };
  }

  private sessionCacheKey(accountId: string): string {
    return `session:copart:${accountId}`;
  }

  async loadSessionState(accountId: string): Promise<AuctionSessionState | null> {
    // Try Redis cache first
    const cached = await this.redisCache.get(this.sessionCacheKey(accountId));
    if (cached) {
      try {
        const parsed = JSON.parse(this.decrypt(cached)) as AuctionSessionState;
        if (parsed && Date.parse(parsed.expiresAt) > Date.now()) {
          this.logger.debug(`Session cache hit for account ${accountId}`);
          return parsed;
        }
      } catch {
        // Legacy plaintext cache values are migrated on the next successful DB read.
      }
    }

    // Fall back to DB
    const account = await this.prisma.auctionAccount.findUnique({
      where: { id: accountId },
      select: { sessionPayload: true },
    });

    if (!account?.sessionPayload) {
      return null;
    }

    try {
      const parsed = JSON.parse(this.decrypt(account.sessionPayload)) as AuctionSessionState;

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !Array.isArray(parsed.cookies) ||
        typeof parsed.expiresAt !== 'string'
      ) {
        return null;
      }

      if (Date.parse(parsed.expiresAt) <= Date.now()) {
        await this.clearSessionState(accountId);
        return null;
      }

      // Populate Redis cache from DB
      const ttlSeconds = Math.floor((Date.parse(parsed.expiresAt) - Date.now()) / 1000);
      if (ttlSeconds > 0) {
        await this.redisCache.set(
          this.sessionCacheKey(accountId),
          this.encrypt(JSON.stringify(parsed)),
          ttlSeconds,
        );
      }

      return parsed;
    } catch {
      return null;
    }
  }

  async saveSessionState(
    accountId: string,
    sessionState: AuctionSessionState,
    options?: {
      copartEmail?: string;
      copartPassword?: string;
      linkedByUserId?: string;
      linkedByUserEmail?: string;
    },
  ): Promise<void> {
    const nextSessionState: AuctionSessionState = {
      ...sessionState,
      ...(options?.copartEmail ? { copartEmail: options.copartEmail } : {}),
      ...(options?.linkedByUserId ? { linkedByUserId: options.linkedByUserId } : {}),
      ...(options?.linkedByUserEmail ? { linkedByUserEmail: options.linkedByUserEmail } : {}),
      ...(options?.linkedByUserId || options?.linkedByUserEmail
        ? { linkedAt: new Date().toISOString() }
        : {}),
    };

    const dataToUpdate: Prisma.AuctionAccountUpdateInput = {
      sessionPayload: this.encrypt(JSON.stringify(nextSessionState)),
    };

    if (options?.copartEmail) {
      dataToUpdate.email = this.encrypt(options.copartEmail);
    }

    if (options?.copartPassword) {
      dataToUpdate.password = this.encrypt(options.copartPassword);
    }

    // Save to DB (encrypted)
    await this.prisma.auctionAccount.update({
      where: { id: accountId },
      data: dataToUpdate,
    });

    // Cache in Redis
    const ttlSeconds = Math.floor((Date.parse(nextSessionState.expiresAt) - Date.now()) / 1000);
    if (ttlSeconds > 0) {
      await this.redisCache.set(
        this.sessionCacheKey(accountId),
        this.encrypt(JSON.stringify(nextSessionState)),
        ttlSeconds,
      );
    }
  }

  async clearSessionState(accountId: string): Promise<void> {
    await this.prisma.auctionAccount.update({
      where: { id: accountId },
      data: {
        sessionPayload: null,
      },
    });

    await this.redisCache.del(this.sessionCacheKey(accountId));
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const account = await tx.auctionAccount.findUnique({
        where: { id },
        select: {
          id: true,
          dealerId: true,
          deletedAt: true,
          dealer: {
            select: {
              defaultAuctionAccountId: true,
            },
          },
        },
      });

      if (!account || account.deletedAt) {
        throw new NotFoundException('Auction account not found');
      }

      const [vehicles, bids, invoices] = await Promise.all([
        tx.vehicle.findMany({
          where: { auctionAccountId: id },
          select: { id: true },
        }),
        tx.bid.findMany({
          where: {
            OR: [{ auctionAccountId: id }, { vehicle: { auctionAccountId: id } }],
          },
          select: { id: true },
        }),
        tx.invoice.findMany({
          where: { auctionAccountId: id },
          select: { id: true },
        }),
      ]);

      const vehicleIds = vehicles.map((vehicle) => vehicle.id);
      const bidIds = bids.map((bid) => bid.id);
      const invoiceIds = invoices.map((invoice) => invoice.id);

      await tx.activityEvent.deleteMany({
        where: {
          OR: [
            { auctionAccountId: id },
            ...(vehicleIds.length > 0 ? [{ vehicleId: { in: vehicleIds } }] : []),
            ...(bidIds.length > 0 ? [{ bidId: { in: bidIds } }] : []),
            ...(invoiceIds.length > 0 ? [{ invoiceId: { in: invoiceIds } }] : []),
          ],
        },
      });

      await tx.vehicleAssignment.deleteMany({
        where: { auctionAccountId: id },
      });

      await tx.invoice.deleteMany({
        where: { auctionAccountId: id },
      });

      await tx.vehicle.deleteMany({
        where: { auctionAccountId: id },
      });

      await tx.auctionAccountAccessGrant.deleteMany({
        where: { auctionAccountId: id },
      });

      await tx.auctionAccount.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          sessionPayload: null,
          lastRunStatus: null,
          lastExtractedValue: null,
          lastRunDetails: Prisma.DbNull,
          lastSessionExpiresAt: null,
          lastRunAt: null,
        },
      });

      if (account.dealer.defaultAuctionAccountId !== id) {
        return;
      }

      const replacementAccount = await tx.auctionAccount.findFirst({
        where: {
          dealerId: account.dealerId,
          id: { not: id },
          deletedAt: null,
        },
        orderBy: [{ lastRunAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
        select: { id: true },
      });

      await tx.dealer.update({
        where: { id: account.dealerId },
        data: { defaultAuctionAccountId: replacementAccount?.id ?? null },
      });
    });

    await this.redisCache.del(this.sessionCacheKey(id));
  }

  async getAutomationAccount(id: string, actor: AuthUser): Promise<AuctionAutomationAccount> {
    if (actor.role !== Role.ADMIN && actor.role !== Role.DEALER && actor.role !== Role.BROKER) {
      throw new ForbiddenException(
        'Only admin, dealer, and broker users can run auction automation',
      );
    }

    const account = await this.prisma.auctionAccount.findFirst({
      where: { id, deletedAt: null },
      include: {
        dealer: {
          select: {
            ownerId: true,
          },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Auction account not found');
    }

    if (actor.role === Role.DEALER && account.dealer.ownerId !== actor.id) {
      throw new ForbiddenException('Dealer can only access auction accounts for owned dealers');
    }

    return this.toAutomationAccount(account);
  }

  async getAutomationAccountById(id: string): Promise<AuctionAutomationAccount> {
    const account = await this.prisma.auctionAccount.findFirst({
      where: { id, deletedAt: null },
    });

    if (!account) {
      throw new NotFoundException('Auction account not found');
    }

    return this.toAutomationAccount(account);
  }

  async getAccessibleAutomationAccount(
    id: string,
    actor: AuthUser,
  ): Promise<AuctionAutomationAccount> {
    const dealerIds = await this.resolveDealerIdsForActor(actor);

    if (dealerIds.length === 0) {
      throw new ForbiddenException('No dealer scope found for this user');
    }

    const account = await this.prisma.auctionAccount.findFirst({
      where: { id, deletedAt: null },
    });

    if (!account) {
      throw new NotFoundException('Auction account not found');
    }

    if (!dealerIds.includes(account.dealerId)) {
      throw new ForbiddenException('You do not have access to this auction account');
    }

    if (actor.role === Role.BROKER || actor.role === Role.CUSTOMER) {
      const grant = await this.resolveAccountGrantForActor(
        account.id,
        account.dealerId,
        actor,
        true,
      );

      if (!grant || !grant.canPlaceLiveBids) {
        throw new ForbiddenException(
          'You do not have live bidding access for this auction account',
        );
      }
    }

    return this.toAutomationAccount(account);
  }

  async updateRunMetadata(
    id: string,
    data: {
      lastRunStatus: string;
      lastExtractedValue?: string | null;
      lastRunDetails?: AuctionRunDetails | null;
      lastSessionExpiresAt?: Date | null;
      lastRunAt: Date;
    },
  ): Promise<void> {
    await this.prisma.auctionAccount.update({
      where: { id },
      data: {
        lastRunStatus: data.lastRunStatus,
        lastExtractedValue: data.lastExtractedValue ?? null,
        lastRunDetails: data.lastRunDetails ?? Prisma.JsonNull,
        lastSessionExpiresAt: data.lastSessionExpiresAt ?? null,
        lastRunAt: data.lastRunAt,
      },
    });

    if (data.lastRunStatus === 'success' || data.lastRunStatus === 'failed') {
      await this.prisma.auctionAccount.updateMany({
        where: { id, setupStatus: 'running' },
        data:
          data.lastRunStatus === 'success'
            ? { setupStatus: 'succeeded', setupLastError: null, setupFinishedAt: new Date() }
            : {
                setupStatus: 'failed',
                setupLastError: data.lastExtractedValue ?? 'Auction account setup failed',
                setupFinishedAt: new Date(),
              },
      });
    }
  }

  async startSetup(id: string, actor: AuthUser): Promise<void> {
    const dealerIds = await this.resolveDealerIdsForActor(actor);
    const updated = await this.prisma.auctionAccount.updateMany({
      where: { id, dealerId: { in: dealerIds }, deletedAt: null },
      data: {
        setupStatus: 'running',
        setupAttempts: { increment: 1 },
        setupLastError: null,
        setupStartedAt: new Date(),
        setupFinishedAt: null,
      },
    });

    if (updated.count === 0) {
      throw new NotFoundException('Auction account not found');
    }
  }

  async getSetupStatus(id: string, actor: AuthUser) {
    const dealerIds = await this.resolveDealerIdsForActor(actor);
    const account = await this.prisma.auctionAccount.findFirst({
      where: { id, dealerId: { in: dealerIds }, deletedAt: null },
      select: {
        id: true,
        platform: true,
        setupStatus: true,
        setupAttempts: true,
        setupLastError: true,
        setupStartedAt: true,
        setupFinishedAt: true,
        lastRunStatus: true,
        lastSessionExpiresAt: true,
      },
    });

    if (!account) {
      throw new NotFoundException('Auction account not found');
    }

    return account;
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  parseAuctionRunDetails(value: Prisma.JsonValue | null): AuctionRunDetails | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }

    return value as unknown as AuctionRunDetails;
  }

  private async resolveDealerIdsForActor(actor: AuthUser): Promise<string[]> {
    if (actor.role === Role.ADMIN) {
      const dealers = await this.prisma.dealer.findMany({
        select: { id: true },
      });

      return dealers.map((dealer) => dealer.id);
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      return dealers.map((dealer) => dealer.id);
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      return broker ? [broker.dealerId] : [];
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      return customer ? [customer.dealerId] : [];
    }

    return [];
  }

  private getNormalizedRow(row: CopartPageRow): CopartNormalizedRow {
    const normalized = row.normalized;

    if (!normalized || typeof normalized !== 'object' || Array.isArray(normalized)) {
      return {};
    }

    return normalized as CopartNormalizedRow;
  }

  private toCopartLiveRow(
    row: CopartPageRow,
    vehiclesByLotNumber: Map<string, LiveVehicleRecord>,
    visibility?: AccountGrantVisibility,
  ): CopartLiveLaneRow | null {
    const normalized = this.getNormalizedRow(row);
    const rawLotNumber =
      typeof normalized.lotNumber === 'string' ? normalized.lotNumber.trim() : '';
    const laneName = typeof normalized.lane === 'string' ? normalized.lane : null;
    const yardNumber = typeof normalized.yardNumber === 'string' ? normalized.yardNumber : null;
    const condition = typeof normalized.condition === 'string' ? normalized.condition : null;
    const itemNumbers = typeof normalized.itemNumbers === 'string' ? normalized.itemNumbers : null;
    const hasLaneSummary = Boolean(laneName || condition || itemNumbers);

    if (!rawLotNumber && !hasLaneSummary) {
      return null;
    }

    const lotNumber =
      rawLotNumber ||
      [
        laneName,
        itemNumbers,
        condition,
        String(row.values?.['Sale name'] ?? row.values?.['Location'] ?? '')
          .replace(/[^a-zA-Z]/g, '')
          .substring(0, 5),
      ]
        .filter((value): value is string => Boolean(value && value.trim()))
        .join('-')
        .replace(/\s+/g, '-')
        .toLowerCase();
    const vehicle = vehiclesByLotNumber.get(lotNumber);
    const latestTrackedBid = vehicle?.bids[0] ? Number(vehicle.bids[0].amount) : null;
    const year = typeof normalized.year === 'number' ? normalized.year : (vehicle?.year ?? null);
    const make = typeof normalized.make === 'string' ? normalized.make : (vehicle?.make ?? null);
    const model =
      typeof normalized.model === 'string' ? normalized.model : (vehicle?.model ?? null);
    const saleTitle =
      typeof normalized.saleTitle === 'string'
        ? normalized.saleTitle
        : (vehicle?.saleTitle ?? null);
    const normalizedLabel = typeof normalized.label === 'string' ? normalized.label.trim() : '';

    const saleNameFromNormalized =
      typeof normalized.saleName === 'string' ? normalized.saleName.trim() : null;
    const itemNumbersStr =
      typeof normalized.itemNumbers === 'string' ? normalized.itemNumbers : (itemNumbers ?? null);

    const summaryLabel = [
      saleNameFromNormalized,
      condition,
      itemNumbersStr ? `${itemNumbersStr} Items` : null,
    ]
      .filter((value): value is string => Boolean(value && value.trim()))
      .join(' · ');

    const label =
      [year, make, model]
        .filter(
          (value): value is string | number =>
            value !== null && value !== undefined && String(value).trim().length > 0,
        )
        .map((value) => String(value).trim())
        .join(' ') ||
      saleTitle ||
      normalizedLabel ||
      summaryLabel ||
      `Lot ${lotNumber}`;
    const referenceLabel = rawLotNumber
      ? `Lot #${rawLotNumber}`
      : summaryLabel || 'Auction Summary';

    const rawSaleTime = typeof normalized.rawSaleTime === 'string' ? normalized.rawSaleTime : null;
    const auctionDate =
      rawSaleTime ||
      (typeof normalized.auctionDate === 'string'
        ? normalized.auctionDate
        : (vehicle?.auctionDate?.toISOString() ?? null));

    if (visibility && !visibility.canSeeUnscheduledVehicles && !auctionDate) {
      return null;
    }

    const sellerName =
      visibility && !visibility.canSeeSellerName
        ? null
        : typeof normalized.sellerName === 'string'
          ? normalized.sellerName
          : (vehicle?.sellerName ?? null);

    const sellerHighlights =
      visibility && !visibility.canSeeSellerName
        ? []
        : Array.isArray(normalized.sellerHighlights)
          ? normalized.sellerHighlights.filter(
              (value): value is string => typeof value === 'string',
            )
          : (vehicle?.sellerHighlights ?? []);

    const myMaxBid =
      visibility && !visibility.canSeeMaxBid
        ? null
        : typeof normalized.myMaxBid === 'number'
          ? normalized.myMaxBid
          : latestTrackedBid;

    const invoiceAmount =
      visibility && (!visibility.canViewInvoices || !visibility.canSeeExactFees)
        ? null
        : typeof normalized.invoiceAmount === 'number'
          ? normalized.invoiceAmount
          : null;

    const paymentStatus =
      visibility && !visibility.canViewPayments
        ? null
        : typeof normalized.paymentStatus === 'string'
          ? normalized.paymentStatus
          : null;

    const visibleSaleTitle = visibility && !visibility.canSeeAuctionName ? null : saleTitle;
    const auctionState = this.resolveAuctionState(normalized.auctionState);

    return {
      lotNumber,
      referenceLabel,
      vehicleId: vehicle?.id ?? null,
      label: visibility && !visibility.canSeeAuctionName ? referenceLabel : label,
      auctionState,
      location:
        typeof normalized.location === 'string' ? normalized.location : (vehicle?.location ?? null),
      auctionDate,
      imageUrl:
        typeof normalized.imageUrl === 'string'
          ? normalized.imageUrl
          : (vehicle?.imageUrl ?? row.imageUrl ?? null),
      sourceUrl:
        typeof normalized.sourceUrl === 'string'
          ? normalized.sourceUrl
          : (row.primaryUrl ?? vehicle?.sourceUrl ?? null),
      viewListUrl:
        typeof normalized.viewListUrl === 'string'
          ? normalized.viewListUrl
          : (row.viewListUrl ?? null),
      currentBid:
        typeof normalized.currentBid === 'number' ? normalized.currentBid : latestTrackedBid,
      myMaxBid,
      invoiceAmount,
      bidStatus: typeof normalized.bidStatus === 'string' ? normalized.bidStatus : null,
      paymentStatus,
      status:
        vehicle?.status ?? (typeof normalized.bidStatus === 'string' ? normalized.bidStatus : null),
      year,
      make,
      model,
      damage: typeof normalized.damage === 'string' ? normalized.damage : (vehicle?.damage ?? null),
      titleCode:
        typeof normalized.titleCode === 'string'
          ? normalized.titleCode
          : (vehicle?.titleCode ?? null),
      saleTitle: visibleSaleTitle,
      laneName,
      yardNumber,
      condition,
      itemNumbers,
      sellerName,
      sellerHighlights,
      estimatedValue:
        typeof normalized.estimatedValue === 'number'
          ? normalized.estimatedValue
          : (vehicle?.estimatedValue ?? null),
      localStatus: vehicle?.status ?? null,
      latestTrackedBid,
    };
  }

  private expandLiveFeedLanes(lanes: CopartLiveLane[]): CopartLiveLane[] {
    return lanes.flatMap((lane) => {
      if (lane.key !== 'todays-auctions') {
        return [lane];
      }

      const liveNowRows = lane.rows.filter((row) => row.auctionState === 'live-now');
      const laterTodayRows = lane.rows.filter((row) => row.auctionState === 'later-today');
      const unsortedRows = lane.rows.filter((row) => row.auctionState === 'unknown');

      if (liveNowRows.length === 0 && laterTodayRows.length === 0) {
        return [lane];
      }

      const expandedLanes: CopartLiveLane[] = [
        {
          key: 'live-right-now',
          label: 'Live Right Now',
          rowCount: liveNowRows.length,
          emptyMessage: liveNowRows.length > 0 ? null : 'No Copart auctions are live right now.',
          rows: liveNowRows,
        },
        {
          key: 'later-today',
          label: 'Later Today',
          rowCount: laterTodayRows.length,
          emptyMessage:
            laterTodayRows.length > 0 ? null : 'No later Copart auctions were detected for today.',
          rows: laterTodayRows,
        },
      ];

      if (unsortedRows.length > 0) {
        expandedLanes.push({
          ...lane,
          label: "Today's Auctions",
          rowCount: unsortedRows.length,
          rows: unsortedRows,
        });
      }

      return expandedLanes;
    });
  }

  private getLiveNowRows(lanes: CopartLiveLane[]): CopartLiveLaneRow[] {
    const liveRightNowLane = lanes.find((lane) => lane.key === 'live-right-now');

    if (liveRightNowLane) {
      return liveRightNowLane.rows;
    }

    const todaysAuctionLane = lanes.find((lane) => lane.key === 'todays-auctions');

    if (todaysAuctionLane?.rows.length) {
      return todaysAuctionLane.rows.filter((row) => row.auctionState === 'live-now');
    }

    return [];
  }

  private getLaterTodayRows(lanes: CopartLiveLane[]): CopartLiveLaneRow[] {
    return lanes.find((lane) => lane.key === 'later-today')?.rows ?? [];
  }

  private resolveAuctionState(
    value: CopartNormalizedRow[string],
  ): 'live-now' | 'later-today' | 'unknown' {
    return value === 'live-now' || value === 'later-today' ? value : 'unknown';
  }

  private encrypt(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);

    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  private decrypt(payload: string): string {
    const [ivB64, tagB64, encryptedB64] = payload.split(':');

    if (!ivB64 || !tagB64 || !encryptedB64) {
      throw new Error('Invalid encrypted payload format');
    }

    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const encrypted = Buffer.from(encryptedB64, 'base64');

    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  }

  private toAutomationAccount(
    account: Pick<AuctionAccount, 'id' | 'dealerId' | 'platform' | 'status' | 'email' | 'password'>,
  ): AuctionAutomationAccount {
    try {
      return {
        id: account.id,
        dealerId: account.dealerId,
        platform: account.platform,
        status: account.status,
        email: this.decrypt(account.email),
        password: this.decrypt(account.password),
      };
    } catch (error) {
      this.logger.warn(
        `Auction account ${account.id} has stored credentials that could not be decrypted for automation: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      throw new BadRequestException(
        'Auction account credentials are unreadable. Update the account email and password, then try refreshing the session again.',
      );
    }
  }

  private toPublic(account: AuctionAccount, isDefault = false): PublicAuctionAccount {
    const { password, email, sessionPayload, ...rest } = account;
    return {
      ...rest,
      email: this.decrypt(email),
      isDefault,
    };
  }

  private async resolveCopartAccountForActor(actor: AuthUser, dealerIds: string[]) {
    const visibility = await this.resolveVisibilityForActor(actor);
    const defaultAccountIds = await this.resolveDefaultAuctionAccountIds(dealerIds);

    const baseOrderBy: Prisma.AuctionAccountOrderByWithRelationInput[] = [
      { lastRunAt: 'desc' },
      { updatedAt: 'desc' },
    ];

    if (actor.role !== Role.BROKER && actor.role !== Role.CUSTOMER) {
      const defaultAccount =
        defaultAccountIds.length > 0
          ? await this.prisma.auctionAccount.findFirst({
              where: {
                id: { in: defaultAccountIds },
                platform: 'copart',
                deletedAt: null,
              },
              orderBy: baseOrderBy,
            })
          : null;

      const account =
        defaultAccount ??
        (await this.prisma.auctionAccount.findFirst({
          where: {
            dealerId: { in: dealerIds },
            platform: 'copart',
            deletedAt: null,
          },
          orderBy: baseOrderBy,
        }));

      return { account, visibility };
    }

    const grantWhere = await this.buildActorGrantWhere(actor);

    const accessibleWhere: Prisma.AuctionAccountWhereInput = {
      dealerId: { in: dealerIds },
      platform: 'copart',
      deletedAt: null,
      accessGrants: {
        some: {
          ...grantWhere,
          canViewLiveBids: true,
        },
      },
    };

    const defaultAccount =
      defaultAccountIds.length > 0
        ? await this.prisma.auctionAccount.findFirst({
            where: {
              ...accessibleWhere,
              id: { in: defaultAccountIds },
            },
            orderBy: baseOrderBy,
          })
        : null;

    const account =
      defaultAccount ??
      (await this.prisma.auctionAccount.findFirst({
        where: accessibleWhere,
        orderBy: baseOrderBy,
      }));

    return { account, visibility };
  }

  private async resolveDefaultAuctionAccountIds(dealerIds: string[]): Promise<string[]> {
    if (dealerIds.length === 0) {
      return [];
    }

    const dealers = await this.prisma.dealer.findMany({
      where: { id: { in: dealerIds } },
      select: { defaultAuctionAccountId: true },
    });

    return dealers
      .map((dealer) => dealer.defaultAuctionAccountId)
      .filter((accountId): accountId is string => Boolean(accountId));
  }

  private async resolveAccountGrantForActor(
    accountId: string,
    dealerId: string,
    actor: AuthUser,
    requireLiveBidAccess: boolean,
  ) {
    if (actor.role !== Role.BROKER && actor.role !== Role.CUSTOMER) {
      return null;
    }

    const grantWhere = await this.buildActorGrantWhere(actor);

    return this.prisma.auctionAccountAccessGrant.findFirst({
      where: {
        auctionAccountId: accountId,
        dealerId,
        ...grantWhere,
        ...(requireLiveBidAccess ? { canPlaceLiveBids: true } : {}),
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  private async buildActorGrantWhere(
    actor: AuthUser,
  ): Promise<Prisma.AuctionAccountAccessGrantWhereInput> {
    const now = new Date();

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker) {
        throw new ForbiddenException('Broker profile not found');
      }

      return {
        dealerId: broker.dealerId,
        status: AccessGrantStatus.active,
        AND: [
          {
            OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          },
          {
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        ],
        OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
      };
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!customer) {
        throw new ForbiddenException('Customer profile not found');
      }

      return {
        dealerId: customer.dealerId,
        status: AccessGrantStatus.active,
        AND: [
          {
            OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          },
          {
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        ],
        OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
      };
    }

    return {
      status: AccessGrantStatus.active,
    };
  }

  private async resolveVisibilityForActor(actor: AuthUser): Promise<AccountGrantVisibility> {
    if (actor.role !== Role.CUSTOMER) {
      return {
        canViewInvoices: true,
        canViewPayments: true,
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeExactFees: true,
        canSeeMaxBid: true,
        canSeeUnscheduledVehicles: true,
        canPlaceLiveBids: actor.role === Role.BROKER,
      };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: {
        id: true,
        policy: {
          select: {
            canSeeAuctionName: true,
            canSeeSellerName: true,
            canSeeExactFees: true,
            canSeeMaxBid: true,
            canSeeUnscheduledVehicles: true,
          },
        },
      },
    });

    if (!customer) {
      throw new ForbiddenException('Customer profile not found');
    }

    const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
      where: {
        ...(await this.buildActorGrantWhere(actor)),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        canViewInvoices: true,
        canViewPayments: true,
        hideMaxBidFromCustomer: true,
        canPlaceLiveBids: true,
      },
    });

    return {
      canViewInvoices: grant?.canViewInvoices ?? true,
      canViewPayments: grant?.canViewPayments ?? true,
      canSeeAuctionName: customer.policy?.canSeeAuctionName ?? true,
      canSeeSellerName: customer.policy?.canSeeSellerName ?? true,
      canSeeExactFees: customer.policy?.canSeeExactFees ?? false,
      canSeeMaxBid: grant?.hideMaxBidFromCustomer
        ? false
        : (customer.policy?.canSeeMaxBid ?? false),
      canSeeUnscheduledVehicles: customer.policy?.canSeeUnscheduledVehicles ?? false,
      canPlaceLiveBids: grant?.canPlaceLiveBids ?? false,
    };
  }

  async update(
    id: string,
    dto: UpdateAuctionAccountDto,
    actor: AuthUser,
  ): Promise<PublicAuctionAccount> {
    if (dto.dealerId && actor.role !== Role.ADMIN) {
      throw new ForbiddenException('Only administrators can reassign an auction account');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const account = await tx.auctionAccount.findUnique({
        where: { id },
        select: {
          id: true,
          dealerId: true,
          email: true,
          password: true,
          platform: true,
          status: true,
          sessionPayload: true,
          lastRunStatus: true,
          lastExtractedValue: true,
          lastRunDetails: true,
          lastSessionExpiresAt: true,
          lastRunAt: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
          dealer: {
            select: {
              defaultAuctionAccountId: true,
            },
          },
        },
      });

      if (!account || account.deletedAt) {
        throw new NotFoundException('Auction account not found');
      }

      const { email, password, status, platform, isDefault, dealerId } = dto;
      const dataToUpdate: Prisma.AuctionAccountUpdateInput = {};

      if (platform) dataToUpdate.platform = platform;
      if (email) {
        const normalizedEmail = this.normalizeEmail(email);
        dataToUpdate.email = this.encrypt(normalizedEmail);
        dataToUpdate.normalizedEmail = normalizedEmail;
      }
      if (password) dataToUpdate.password = this.encrypt(password);
      if (status) dataToUpdate.status = status;

      if (dealerId && dealerId !== account.dealerId) {
        const destinationDealer = await tx.dealer.findUnique({
          where: { id: dealerId },
          select: { id: true, defaultAuctionAccountId: true },
        });

        if (!destinationDealer) {
          throw new BadRequestException('Destination dealer does not exist');
        }

        dataToUpdate.dealer = { connect: { id: dealerId } };
        await tx.auctionAccountAccessGrant.updateMany({
          where: { auctionAccountId: id, status: AccessGrantStatus.active },
          data: { status: AccessGrantStatus.revoked },
        });

        if (account.dealer.defaultAuctionAccountId === id) {
          const replacement = await tx.auctionAccount.findFirst({
            where: { dealerId: account.dealerId, id: { not: id }, deletedAt: null },
            orderBy: { updatedAt: 'desc' },
            select: { id: true },
          });
          await tx.dealer.update({
            where: { id: account.dealerId },
            data: { defaultAuctionAccountId: replacement?.id ?? null },
          });
        }

        if (!destinationDealer.defaultAuctionAccountId) {
          await tx.dealer.update({
            where: { id: dealerId },
            data: { defaultAuctionAccountId: id },
          });
        }
      }

      const updatedAccount = await tx.auctionAccount.update({
        where: { id },
        data: dataToUpdate,
      });

      let defaultAuctionAccountId = account.dealer.defaultAuctionAccountId;

      if (isDefault) {
        await tx.dealer.update({
          where: { id: account.dealerId },
          data: { defaultAuctionAccountId: account.id },
        });
        defaultAuctionAccountId = account.id;
      }

      return {
        account: updatedAccount,
        isDefault: defaultAuctionAccountId === updatedAccount.id,
        reassigned: Boolean(dealerId && dealerId !== account.dealerId),
      };
    });

    if (updated.reassigned && dto.dealerId) {
      await this.activityService.record({
        dealerId: dto.dealerId,
        actorUserId: actor.id,
        auctionAccountId: id,
        type: 'access_grant_updated',
        title: 'Auction account reassigned',
        body: 'Auction account moved to a different dealer and active access grants were revoked.',
        metadata: { accountId: id, reassignedToDealerId: dto.dealerId },
      });
    }

    return this.toPublic(updated.account, updated.isDefault);
  }

  async createAccessGrant(accountId: string, actor: AuthUser, dto: CreateAccessGrantDto) {
    const account = await this.prisma.auctionAccount.findUnique({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException('Auction account not found');
    }

    if (dto.brokerId) {
      const broker = await this.prisma.broker.findUnique({
        where: { id: dto.brokerId },
        select: { id: true, dealerId: true },
      });
      if (!broker || broker.dealerId !== account.dealerId) {
        throw new ForbiddenException('Broker does not belong to the auction account dealer');
      }
    }

    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
        select: { id: true, dealerId: true },
      });
      if (!customer || customer.dealerId !== account.dealerId) {
        throw new ForbiddenException('Customer does not belong to the auction account dealer');
      }
    }

    const grant = await this.prisma.auctionAccountAccessGrant.create({
      data: {
        auctionAccountId: accountId,
        dealerId: account.dealerId,
        grantedByUserId: actor.id,
        customerId: dto.customerId,
        brokerId: dto.brokerId,
        status: dto.status ?? AccessGrantStatus.active,
        canViewLiveBids: dto.canViewLiveBids ?? true,
        canPlacePreBids: dto.canPlacePreBids ?? true,
        canPlaceLiveBids: dto.canPlaceLiveBids ?? true,
        canViewInvoices: dto.canViewInvoices ?? true,
        canViewPayments: dto.canViewPayments ?? true,
        hideAuctionCredentials: dto.hideAuctionCredentials ?? true,
        hideMaxBidFromCustomer: dto.hideMaxBidFromCustomer ?? true,
        requireLogoutCode: dto.requireLogoutCode ?? false,
      },
    });

    await this.activityService.record({
      dealerId: account.dealerId,
      actorUserId: actor.id,
      brokerId: grant.brokerId,
      customerId: grant.customerId,
      auctionAccountId: accountId,
      type: 'access_grant_created',
      title: 'Auction account connection created',
      body: `Connected ${grant.customerId ? 'customer' : 'broker'} access to the auction account.`,
      metadata: {
        grantId: grant.id,
        status: grant.status,
      },
    });

    return grant;
  }

  async removeAccessGrant(accountId: string, grantId: string, actor: AuthUser) {
    const grant = await this.prisma.auctionAccountAccessGrant.findUnique({
      where: { id: grantId },
    });
    if (!grant || grant.auctionAccountId !== accountId) {
      throw new NotFoundException('Access grant not found');
    }

    await this.prisma.auctionAccountAccessGrant.update({
      where: { id: grantId },
      data: {
        status: AccessGrantStatus.revoked,
      },
    });

    await this.activityService.record({
      dealerId: grant.dealerId,
      actorUserId: actor.id,
      brokerId: grant.brokerId,
      customerId: grant.customerId,
      auctionAccountId: grant.auctionAccountId,
      type: 'access_grant_updated',
      title: 'Auction account connection revoked',
      body: `Revoked ${grant.customerId ? 'customer' : 'broker'} access to the auction account.`,
      metadata: {
        grantId: grant.id,
        previousStatus: grant.status,
        nextStatus: AccessGrantStatus.revoked,
      },
    });
  }
}
