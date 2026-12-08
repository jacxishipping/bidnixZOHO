import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AccessGrantStatus, AuctionPlatform, Prisma, Vehicle } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { PrismaService } from '../../database/prisma.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { ActivityService } from '../activity/activity.service';

import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { ImportCopartLotDto } from './dto/import-copart-lot.dto';
import { SaveLotWatchlistItemDto } from './dto/save-lot-watchlist-item.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleQueryDto } from './dto/vehicle-query.dto';

type InvoiceSummarySource = {
  total?: Prisma.Decimal | number | string | null;
  payments: Array<{ amount: Prisma.Decimal | number | string }>;
};

type CopartVehicleFields = {
  sourceUrl?: string | null;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  vin?: string | null;
  location?: string | null;
  titleCode?: string | null;
  damage?: string | null;
  odometer?: string | null;
  estimatedValue?: number | null;
  auctionDate?: Date | null;
  description?: string | null;
  imageUrl?: string | null;
  imageUrls?: string[] | null;
  sellerName?: string | null;
  saleTitle?: string | null;
  sellerHighlights?: string[] | null;
  specifications?: Record<string, string> | null;
};

type CopartPublicSearchResult = Awaited<
  ReturnType<CopartSessionService['searchPublicInventory']>
>['results'][number];

type CopartLotImportContext = {
  dealerId: string;
  brokerId: string;
  customerId: string;
  auctionAccountId: string;
};

type VehicleVisibility = {
  hasGrantAccess: boolean;
  accessibleAuctionAccountIds?: string[];
  ownedDealerIds?: string[];
  brokerId?: string;
  hideAuctionName?: boolean;
  hideSellerName?: boolean;
  hideMaxBid?: boolean;
  hideUnscheduled?: boolean;
};

type LotWatchlistScope = 'mine' | 'all';

const PUBLIC_SEARCH_CACHE_TTL_SECONDS = 5 * 60;
const PUBLIC_LOT_CACHE_TTL_SECONDS = 10 * 60;

@Injectable()
export class VehiclesService {
  private readonly inflightPublicRequests = new Map<string, Promise<unknown>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly copartSessionService: CopartSessionService,
    private readonly activityService: ActivityService,
    @Optional() private readonly redisCache?: RedisCacheService,
  ) {}

  private async runSingleFlight<T>(key: string, work: () => Promise<T>): Promise<T> {
    const existing = this.inflightPublicRequests.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = work().finally(() => {
      this.inflightPublicRequests.delete(key);
    });
    this.inflightPublicRequests.set(key, promise);
    return promise;
  }

  async searchPublicCopartInventory(query: string, limit?: number) {
    const normalizedQuery = query.trim().toLowerCase();
    const cacheKey = `copart:public:search:${normalizedQuery}:${limit ?? 24}`;

    if (this.redisCache) {
      const cached = await this.redisCache.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached) as Awaited<
            ReturnType<CopartSessionService['searchPublicInventory']>
          >;
        } catch {
          // Ignore malformed cache entries and refetch.
        }
      }
    }

    return this.runSingleFlight(cacheKey, async () => {
      const result = await this.copartSessionService.searchPublicInventory(query, limit);
      if (this.redisCache && Array.isArray(result?.results) && result.results.length > 0) {
        await this.redisCache.set(
          cacheKey,
          JSON.stringify(result),
          PUBLIC_SEARCH_CACHE_TTL_SECONDS,
        );
      }
      return result;
    });
  }

  async searchAuthenticatedCopartInventory(
    actor: AuthUser,
    query: string,
    limit?: number,
    requestedAccountId?: string,
  ) {
    const visibility = await this.resolveActorVisibility(actor);

    if (visibility && !visibility.hasGrantAccess) {
      throw new ForbiddenException('You do not have access to an auction account for this search');
    }

    const account = await this.prisma.auctionAccount.findFirst({
      where: {
        platform: AuctionPlatform.copart,
        deletedAt: null,
        ...(requestedAccountId ? { id: requestedAccountId } : {}),
        ...(visibility?.ownedDealerIds ? { dealerId: { in: visibility.ownedDealerIds } } : {}),
        ...(visibility?.accessibleAuctionAccountIds
          ? { id: { in: visibility.accessibleAuctionAccountIds } }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    if (!account) {
      throw new ForbiddenException(
        'No accessible Copart account is available for authenticated search',
      );
    }

    const authenticatedSearch = await this.copartSessionService.searchAuthenticatedInventory(
      account.id,
      actor,
      query,
      limit,
    );

    if (authenticatedSearch.results.length > 0) {
      return authenticatedSearch;
    }

    return this.copartSessionService.searchPublicInventory(query, limit);
  }

  async getAuthenticatedCopartLotDetail(
    actor: AuthUser,
    lotInput: string,
    requestedAccountId?: string,
  ) {
    const lotNumber = this.parseCopartLotNumber(lotInput);
    const visibility = await this.resolveActorVisibility(actor);

    if (visibility && !visibility.hasGrantAccess) {
      throw new ForbiddenException('You do not have access to an auction account for this lot');
    }

    const account = await this.prisma.auctionAccount.findFirst({
      where: {
        platform: AuctionPlatform.copart,
        deletedAt: null,
        ...(requestedAccountId ? { id: requestedAccountId } : {}),
        ...(visibility?.ownedDealerIds ? { dealerId: { in: visibility.ownedDealerIds } } : {}),
        ...(visibility?.accessibleAuctionAccountIds
          ? { id: { in: visibility.accessibleAuctionAccountIds } }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    if (!account) {
      throw new ForbiddenException(
        'No accessible Copart account is available for authenticated detail',
      );
    }

    return this.copartSessionService.fetchAuthenticatedLotDetail(account.id, actor, lotNumber);
  }

  async getPublicCopartLotDetail(lotInput: string) {
    const lotNumber = this.parseCopartLotNumber(lotInput);
    const cacheKey = `copart:public:lot:${lotNumber}`;

    if (this.redisCache) {
      const cached = await this.redisCache.get(cacheKey);
      if (cached) {
        try {
          return JSON.parse(cached) as ReturnType<VehiclesService['buildCopartVehicleData']> & {
            lotNumber: string;
            platform: 'copart';
          };
        } catch {
          // Ignore malformed cache entries and refetch.
        }
      }
    }

    return this.runSingleFlight(cacheKey, async () => {
      const sourceUrl = this.buildCopartLotUrl(lotNumber);
      const [searchPayload, liveDetail] = await Promise.all([
        this.copartSessionService.searchPublicInventory(lotNumber, 24).catch(() => null),
        this.copartSessionService.fetchPublicLotDetail(lotNumber).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);

          console.warn(
            `[VehiclesService] fetchPublicLotDetail failed for ${lotNumber}: ${message}`,
          );
          return null;
        }),
      ]);
      const searchMatch =
        searchPayload?.results.find((result) => result.lotNumber === lotNumber) ?? null;
      const searchFallback = searchMatch
        ? this.buildCopartVehicleDataFromPublicSearchResult(searchMatch)
        : {};

      const payload = {
        lotNumber,
        platform: 'copart' as const,
        ...this.buildCopartVehicleData(
          {
            sourceUrl,
            imageUrls: [],
            sellerHighlights: [],
            ...searchFallback,
          },
          liveDetail,
        ),
      };

      const hasUsefulData = Boolean(
        payload.make ||
        payload.model ||
        payload.vin ||
        (Array.isArray(payload.imageUrls) && payload.imageUrls.length > 0),
      );
      if (this.redisCache && hasUsefulData) {
        await this.redisCache.set(cacheKey, JSON.stringify(payload), PUBLIC_LOT_CACHE_TTL_SECONDS);
      }

      return payload;
    });
  }

  async getLotWatchlist(actor: AuthUser, requestedScope?: string) {
    this.assertLotWatchlistActor(actor);

    const scope: LotWatchlistScope =
      actor.role === Role.ADMIN && requestedScope === 'all' ? 'all' : 'mine';
    const where = await this.buildLotWatchlistWhere(actor, scope);

    const items = await this.prisma.lotWatchlistItem.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      take: scope === 'all' ? 500 : 200,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    return items.map((item) => ({
      ...item,
      isOwnItem: item.userId === actor.id,
    }));
  }

  async saveLotWatchlistItem(actor: AuthUser, dto: SaveLotWatchlistItemDto) {
    this.assertLotWatchlistActor(actor);

    const platform = dto.platform ?? AuctionPlatform.copart;
    const lotNumber = this.normalizeLotNumber(platform, dto.lotNumber);
    const auctionAccountId = await this.resolveLotWatchlistAuctionAccountId(actor, platform);
    const existing = await this.prisma.lotWatchlistItem.findUnique({
      where: {
        userId_platform_lotNumber: {
          userId: actor.id,
          platform,
          lotNumber,
        },
      },
      select: { id: true },
    });
    const imageUrls = this.normalizeStringArray([dto.imageUrl, ...(dto.imageUrls ?? [])]);
    const sellerHighlights = this.normalizeStringArray(dto.sellerHighlights ?? []);
    const auctionDate = dto.auctionDate ? new Date(dto.auctionDate) : null;

    if (dto.auctionDate && Number.isNaN(auctionDate?.getTime())) {
      throw new BadRequestException('Auction date is invalid');
    }

    const sourceUrl =
      dto.sourceUrl?.trim() ||
      (platform === AuctionPlatform.copart ? this.buildCopartLotUrl(lotNumber) : null);

    const item = await this.prisma.lotWatchlistItem.upsert({
      where: {
        userId_platform_lotNumber: {
          userId: actor.id,
          platform,
          lotNumber,
        },
      },
      update: {
        sourceUrl,
        year: dto.year ?? null,
        make: dto.make?.trim() || null,
        model: dto.model?.trim() || null,
        vin: dto.vin?.trim() || null,
        location: dto.location?.trim() || null,
        titleCode: dto.titleCode?.trim() || null,
        damage: dto.damage?.trim() || null,
        odometer: dto.odometer?.trim() || null,
        estimatedValue: dto.estimatedValue ?? null,
        auctionDate,
        description: dto.description?.trim() || null,
        imageUrl: imageUrls[0] ?? (dto.imageUrl?.trim() || null),
        imageUrls,
        sellerName: dto.sellerName?.trim() || null,
        saleTitle: dto.saleTitle?.trim() || null,
        sellerHighlights,
        auctionAccountId,
      },
      create: {
        userId: actor.id,
        platform,
        lotNumber,
        sourceUrl,
        year: dto.year ?? null,
        make: dto.make?.trim() || null,
        model: dto.model?.trim() || null,
        vin: dto.vin?.trim() || null,
        location: dto.location?.trim() || null,
        titleCode: dto.titleCode?.trim() || null,
        damage: dto.damage?.trim() || null,
        odometer: dto.odometer?.trim() || null,
        estimatedValue: dto.estimatedValue ?? null,
        auctionDate,
        description: dto.description?.trim() || null,
        imageUrl: imageUrls[0] ?? (dto.imageUrl?.trim() || null),
        imageUrls,
        sellerName: dto.sellerName?.trim() || null,
        saleTitle: dto.saleTitle?.trim() || null,
        sellerHighlights,
        auctionAccountId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    await this.activityService.record({
      actorUserId: actor.id,
      type: 'watchlist_added',
      title: existing ? 'Lot watchlist updated' : 'Lot watchlist item added',
      body: `${existing ? 'Updated' : 'Added'} ${platform.toUpperCase()} lot ${lotNumber} in the personal watchlist.`,
      metadata: {
        action: existing ? 'updated' : 'created',
        lotNumber,
        platform,
        saleTitle: dto.saleTitle?.trim() || null,
        sourceUrl,
      },
    });

    return {
      ...item,
      isOwnItem: true,
    };
  }

  async removeLotWatchlistItem(actor: AuthUser, lotInput: string, platformInput?: string) {
    this.assertLotWatchlistActor(actor);

    const platform = this.parseWatchlistPlatform(platformInput);
    const lotNumber = this.normalizeLotNumber(platform, lotInput);
    const existing = await this.prisma.lotWatchlistItem.findUnique({
      where: {
        userId_platform_lotNumber: {
          userId: actor.id,
          platform,
          lotNumber,
        },
      },
      select: { id: true, sourceUrl: true },
    });

    const result = await this.prisma.lotWatchlistItem.deleteMany({
      where: {
        userId: actor.id,
        platform,
        lotNumber,
      },
    });

    if (result.count > 0) {
      await this.activityService.record({
        actorUserId: actor.id,
        type: 'watchlist_removed',
        title: 'Lot watchlist item removed',
        body: `Removed ${platform.toUpperCase()} lot ${lotNumber} from the personal watchlist.`,
        metadata: {
          action: 'removed',
          lotNumber,
          platform,
          sourceUrl: existing?.sourceUrl ?? null,
        },
      });
    }

    return { removed: true };
  }

  private async buildLotWatchlistWhere(
    actor: AuthUser,
    scope: LotWatchlistScope,
  ): Promise<Prisma.LotWatchlistItemWhereInput> {
    if (scope === 'all') {
      return {};
    }

    if (actor.role !== Role.DEALER) {
      return { userId: actor.id };
    }

    const accounts = await this.prisma.auctionAccount.findMany({
      where: {
        dealer: { ownerId: actor.id },
        deletedAt: null,
      },
      select: { id: true },
    });
    const auctionAccountIds = accounts.map((account) => account.id);

    return auctionAccountIds.length
      ? {
          OR: [
            { auctionAccountId: { in: auctionAccountIds } },
            { userId: actor.id },
            {
              auctionAccountId: null,
              user: { brokerProfile: { dealer: { ownerId: actor.id } } },
            },
          ],
        }
      : { userId: actor.id };
  }

  private async resolveLotWatchlistAuctionAccountId(
    actor: AuthUser,
    platform: AuctionPlatform,
  ): Promise<string | null> {
    if (platform !== AuctionPlatform.copart || actor.role === Role.ADMIN) {
      return null;
    }

    const visibility = await this.resolveActorVisibility(actor);
    if (!visibility?.hasGrantAccess) {
      throw new ForbiddenException('No accessible Copart account is available for this watchlist');
    }

    const account = await this.prisma.auctionAccount.findFirst({
      where: {
        platform,
        deletedAt: null,
        ...(visibility.ownedDealerIds ? { dealerId: { in: visibility.ownedDealerIds } } : {}),
        ...(visibility.accessibleAuctionAccountIds
          ? { id: { in: visibility.accessibleAuctionAccountIds } }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    if (!account) {
      throw new ForbiddenException('No accessible Copart account is available for this watchlist');
    }

    return account.id;
  }

  private buildVehicleDescription(parts: {
    location?: string | null;
    titleCode?: string | null;
    damage?: string | null;
  }) {
    const description = [
      parts.location ? `Location: ${parts.location}` : null,
      parts.titleCode ? `Title: ${parts.titleCode}` : null,
      parts.damage ? `Damage: ${parts.damage}` : null,
    ].filter((value): value is string => Boolean(value));

    return description.length > 0 ? description.join(' | ') : null;
  }

  private collectGalleryImages(vehicle: { imageUrl?: string | null; imageUrls?: string[] | null }) {
    return Array.from(
      new Set(
        [vehicle.imageUrl, ...(vehicle.imageUrls ?? [])].filter((value): value is string =>
          Boolean(value),
        ),
      ),
    );
  }

  private async persistGalleryImages(id: string, imageUrls: string[]) {
    if (imageUrls.length === 0) {
      return;
    }

    await this.prisma.vehicle.update({
      where: { id },
      data: {
        imageUrl: imageUrls[0],
        imageUrls,
      },
    });
  }

  private parseCopartLotNumber(input: string) {
    const normalized = input.trim();

    if (!normalized) {
      throw new BadRequestException('Enter a Copart lot number or URL');
    }

    const lotMatch = normalized.match(/\/lot\/(\d+)/i);

    if (lotMatch?.[1]) {
      return lotMatch[1];
    }

    const digitsOnly = normalized.replace(/\D/g, '');

    if (digitsOnly.length >= 6) {
      return digitsOnly;
    }

    throw new BadRequestException('Enter a valid Copart lot number or URL');
  }

  private normalizeLotNumber(platform: AuctionPlatform, input: string) {
    if (platform === AuctionPlatform.copart) {
      return this.parseCopartLotNumber(input);
    }

    const normalized = input.trim();

    if (!normalized) {
      throw new BadRequestException('Lot number is required');
    }

    return normalized;
  }

  private parseWatchlistPlatform(platformInput?: string) {
    if (!platformInput) {
      return AuctionPlatform.copart;
    }

    const normalized = platformInput.trim().toLowerCase();

    if (normalized === AuctionPlatform.copart || normalized === AuctionPlatform.iaai) {
      return normalized as AuctionPlatform;
    }

    throw new BadRequestException('Unsupported watchlist platform');
  }

  private normalizeStringArray(values: Array<string | null | undefined>) {
    return Array.from(new Set(values.map((value) => value?.trim() ?? '').filter(Boolean)));
  }

  private assertLotWatchlistActor(actor: AuthUser) {
    if (actor.role === Role.ADMIN || actor.role === Role.DEALER || actor.role === Role.BROKER) {
      return;
    }

    throw new ForbiddenException('Watchlist access is limited to admin, dealer, and broker users');
  }

  private buildCopartLotUrl(lotNumber: string) {
    return `https://www.copart.com/lot/${lotNumber}`;
  }

  private buildCopartVehicleData(
    base: CopartVehicleFields,
    liveDetail: Awaited<ReturnType<CopartSessionService['fetchLotDetail']>> | null,
  ) {
    const safeLiveDetail: Awaited<ReturnType<CopartSessionService['fetchLotDetail']>> =
      liveDetail ?? {
        lotNumber: base.sourceUrl?.match(/\/lot\/(\d+)/i)?.[1] ?? '',
        sourceUrl: null,
        year: null,
        make: null,
        model: null,
        vin: null,
        location: null,
        titleCode: null,
        damage: null,
        odometer: null,
        estimatedValue: null,
        auctionDate: null,
        description: null,
        imageUrl: null,
        imageUrls: [],
        sellerName: null,
        saleTitle: null,
        sellerHighlights: [],
        specifications: {},
      };
    const imageUrls =
      safeLiveDetail.imageUrls.length > 0
        ? safeLiveDetail.imageUrls
        : this.collectGalleryImages(base);
    const description =
      safeLiveDetail.description ??
      this.buildVehicleDescription({
        location: safeLiveDetail.location ?? base.location,
        titleCode: safeLiveDetail.titleCode ?? base.titleCode,
        damage: safeLiveDetail.damage ?? base.damage,
      }) ??
      base.description ??
      null;
    const auctionDate = safeLiveDetail.auctionDate
      ? new Date(safeLiveDetail.auctionDate)
      : (base.auctionDate ?? null);
    const sellerHighlights =
      safeLiveDetail.sellerHighlights.length > 0
        ? safeLiveDetail.sellerHighlights
        : (base.sellerHighlights ?? []);

    return {
      sourceUrl: safeLiveDetail.sourceUrl ?? base.sourceUrl ?? null,
      year: safeLiveDetail.year ?? base.year ?? null,
      make: safeLiveDetail.make ?? base.make ?? null,
      model: safeLiveDetail.model ?? base.model ?? null,
      vin: safeLiveDetail.vin ?? base.vin ?? null,
      location: safeLiveDetail.location ?? base.location ?? null,
      titleCode: safeLiveDetail.titleCode ?? base.titleCode ?? null,
      damage: safeLiveDetail.damage ?? base.damage ?? null,
      odometer: safeLiveDetail.odometer ?? base.odometer ?? null,
      estimatedValue: safeLiveDetail.estimatedValue ?? base.estimatedValue ?? null,
      auctionDate,
      description,
      imageUrl: imageUrls[0] ?? safeLiveDetail.imageUrl ?? base.imageUrl ?? null,
      imageUrls,
      sellerName: safeLiveDetail.sellerName ?? base.sellerName ?? null,
      saleTitle: safeLiveDetail.saleTitle ?? base.saleTitle ?? null,
      sellerHighlights,
      specifications: safeLiveDetail.specifications ?? base.specifications ?? {},
    };
  }

  private buildCopartVehicleDataFromPublicSearchResult(
    result: CopartPublicSearchResult,
  ): CopartVehicleFields {
    const title = result.title?.trim() || null;
    const titleMatch = title?.match(/^(\d{4})\s+([^\s]+)\s*(.*)$/i) ?? null;

    return {
      sourceUrl: result.sourceUrl?.trim() || null,
      year: titleMatch ? Number(titleMatch[1]) : null,
      make: titleMatch?.[2]?.trim() || null,
      model: titleMatch?.[3]?.trim() || null,
      location: result.location?.trim() || null,
      titleCode: result.titleType?.trim() || null,
      damage: result.damage?.trim() || null,
      odometer: result.odometer?.trim() || null,
      estimatedValue: result.estimatedRetailValue ?? null,
      imageUrl: result.imageUrl?.trim() || null,
      imageUrls: result.imageUrl ? [result.imageUrl] : [],
      saleTitle: title,
      sellerHighlights: [],
    };
  }

  private async pickSingleRelation<T extends { id: string }>(
    items: T[],
    requestedId: string | undefined,
    entityLabel: string,
  ) {
    if (requestedId) {
      const match = items.find((item) => item.id === requestedId);

      if (!match) {
        throw new BadRequestException(`${entityLabel} is not available in the selected workspace`);
      }

      return match;
    }

    if (items.length === 1) {
      return items[0];
    }

    if (items.length === 0) {
      throw new BadRequestException(
        `No ${entityLabel.toLowerCase()} is available in the selected workspace`,
      );
    }

    throw new BadRequestException(
      `Multiple ${entityLabel.toLowerCase()} records are available; provide ${entityLabel.toLowerCase()}Id`,
    );
  }

  private async resolveImportDealerId(actor: AuthUser, requestedDealerId?: string) {
    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker) {
        throw new ForbiddenException('Broker profile not found');
      }

      if (requestedDealerId && requestedDealerId !== broker.dealerId) {
        throw new BadRequestException(
          'Broker can only import lots into the assigned dealer workspace',
        );
      }

      return broker.dealerId;
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!customer) {
        throw new ForbiddenException('Customer profile not found');
      }

      if (requestedDealerId && requestedDealerId !== customer.dealerId) {
        throw new BadRequestException(
          'Customer can only import lots into the assigned dealer workspace',
        );
      }

      return customer.dealerId;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: {
          ownerId: actor.id,
          deletedAt: null,
        },
        select: { id: true },
      });

      return (await this.pickSingleRelation(dealers, requestedDealerId, 'Dealer')).id;
    }

    const dealers = await this.prisma.dealer.findMany({
      where: { deletedAt: null },
      select: { id: true },
    });

    return (await this.pickSingleRelation(dealers, requestedDealerId, 'Dealer')).id;
  }

  private async resolveImportBrokerId(
    actor: AuthUser,
    dealerId: string,
    requestedBrokerId?: string,
  ) {
    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker || broker.dealerId !== dealerId) {
        throw new ForbiddenException('Broker profile not found for the selected dealer');
      }

      if (requestedBrokerId && requestedBrokerId !== broker.id) {
        throw new BadRequestException(
          'Broker can only import lots into the assigned broker workspace',
        );
      }

      return broker.id;
    }

    const brokers = await this.prisma.broker.findMany({
      where: {
        dealerId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return (await this.pickSingleRelation(brokers, requestedBrokerId, 'Broker')).id;
  }

  private async resolveImportCustomerId(
    actor: AuthUser,
    dealerId: string,
    requestedCustomerId?: string,
  ) {
    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!customer || customer.dealerId !== dealerId) {
        throw new ForbiddenException('Customer profile not found for the selected dealer');
      }

      if (requestedCustomerId && requestedCustomerId !== customer.id) {
        throw new BadRequestException(
          'Customer can only import lots into the assigned customer workspace',
        );
      }

      return customer.id;
    }

    const customers = await this.prisma.customer.findMany({
      where: {
        dealerId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return (await this.pickSingleRelation(customers, requestedCustomerId, 'Customer')).id;
  }

  private async resolveImportAuctionAccountId(
    actor: AuthUser,
    dealerId: string,
    requestedAuctionAccountId?: string,
  ) {
    const dealer = await this.prisma.dealer.findUnique({
      where: { id: dealerId },
      select: { defaultAuctionAccountId: true },
    });

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }

    const now = new Date();
    const baseWhere: Prisma.AuctionAccountWhereInput = {
      dealerId,
      platform: 'copart',
      deletedAt: null,
    };

    let accessibleWhere = baseWhere;

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      if (!broker) {
        throw new ForbiddenException('Broker profile not found');
      }

      accessibleWhere = {
        ...baseWhere,
        accessGrants: {
          some: {
            status: AccessGrantStatus.active,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            ],
            OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
          },
        },
      };
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      if (!customer) {
        throw new ForbiddenException('Customer profile not found');
      }

      accessibleWhere = {
        ...baseWhere,
        accessGrants: {
          some: {
            status: AccessGrantStatus.active,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            ],
            OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
          },
        },
      };
    }

    const accounts = await this.prisma.auctionAccount.findMany({
      where: accessibleWhere,
      select: { id: true },
      orderBy: [{ lastRunAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const defaultAccountId =
      dealer.defaultAuctionAccountId &&
      accounts.some((account) => account.id === dealer.defaultAuctionAccountId)
        ? dealer.defaultAuctionAccountId
        : undefined;

    if (requestedAuctionAccountId) {
      const requested = accounts.find((account) => account.id === requestedAuctionAccountId);

      if (!requested) {
        throw new BadRequestException(
          'Requested Copart account is not available in the selected workspace',
        );
      }

      return requested.id;
    }

    if (defaultAccountId) {
      return defaultAccountId;
    }

    if (accounts.length === 1) {
      return accounts[0].id;
    }

    if (accounts.length === 0) {
      throw new BadRequestException('No Copart account is available for the selected workspace');
    }

    throw new BadRequestException(
      'Multiple Copart accounts are available; provide auctionAccountId',
    );
  }

  private async resolveCopartLotImportContext(
    dto: ImportCopartLotDto,
    actor: AuthUser,
  ): Promise<CopartLotImportContext> {
    const dealerId = await this.resolveImportDealerId(actor, dto.dealerId);
    const [brokerId, customerId, auctionAccountId] = await Promise.all([
      this.resolveImportBrokerId(actor, dealerId, dto.brokerId),
      this.resolveImportCustomerId(actor, dealerId, dto.customerId),
      this.resolveImportAuctionAccountId(actor, dealerId, dto.auctionAccountId),
    ]);

    return {
      dealerId,
      brokerId,
      customerId,
      auctionAccountId,
    };
  }

  private async refreshCopartVehicleDetails<
    T extends {
      id: string;
      platform?: string | null;
      auctionAccountId?: string | null;
      lotNumber?: string | null;
      sourceUrl?: string | null;
      year?: number | null;
      make?: string | null;
      model?: string | null;
      vin?: string | null;
      location?: string | null;
      titleCode?: string | null;
      damage?: string | null;
      odometer?: string | null;
      estimatedValue?: number | null;
      auctionDate?: Date | null;
      description?: string | null;
      imageUrl?: string | null;
      imageUrls?: string[] | null;
      sellerName?: string | null;
      saleTitle?: string | null;
      sellerHighlights?: string[] | null;
    },
  >(vehicle: T): Promise<T> {
    if (vehicle.platform !== 'copart' || !vehicle.auctionAccountId || !vehicle.lotNumber) {
      return vehicle;
    }

    try {
      const liveDetail = await this.copartSessionService.fetchLotDetail(
        vehicle.auctionAccountId,
        vehicle.lotNumber,
        vehicle.sourceUrl,
      );
      const data = this.buildCopartVehicleData(vehicle, liveDetail);

      await this.prisma.vehicle.update({
        where: { id: vehicle.id },
        data,
      });

      return {
        ...vehicle,
        ...data,
      } as T;
    } catch {
      return vehicle;
    }
  }

  async importCopartLot(dto: ImportCopartLotDto, actor: AuthUser) {
    const lotNumber = this.parseCopartLotNumber(dto.lotInput);
    const sourceUrl = this.buildCopartLotUrl(lotNumber);
    const context = await this.resolveCopartLotImportContext(dto, actor);

    const existingVehicle = await this.prisma.vehicle.findFirst({
      where: {
        dealerId: context.dealerId,
        lotNumber,
      },
    });

    const liveDetail = await this.copartSessionService.fetchLotDetail(
      context.auctionAccountId,
      lotNumber,
      sourceUrl,
    );
    const liveData = this.buildCopartVehicleData(
      {
        sourceUrl,
        imageUrls: [],
        sellerHighlights: [],
      },
      liveDetail,
    );

    if (existingVehicle) {
      await this.prisma.vehicle.update({
        where: { id: existingVehicle.id },
        data: {
          ...liveData,
          auctionAccountId: existingVehicle.auctionAccountId ?? context.auctionAccountId,
        },
      });

      return {
        vehicleId: existingVehicle.id,
        created: false,
        lotNumber,
      };
    }

    const createdVehicle = await this.prisma.vehicle.create({
      data: {
        lotNumber,
        platform: 'copart',
        status: 'watching',
        dealerId: context.dealerId,
        brokerId: context.brokerId,
        customerId: context.customerId,
        auctionAccountId: context.auctionAccountId,
        ...liveData,
      },
      select: { id: true },
    });

    return {
      vehicleId: createdVehicle.id,
      created: true,
      lotNumber,
    };
  }

  private readonly activeGrantWhere = () => {
    const now = new Date();

    return {
      status: AccessGrantStatus.active,
      AND: [
        {
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        },
        {
          OR: [{ endsAt: null }, { endsAt: { gt: now } }],
        },
      ],
    } satisfies Prisma.AuctionAccountAccessGrantWhereInput;
  };

  private readonly mobileVehicleInclude = {
    dealer: {
      select: {
        id: true,
        name: true,
      },
    },
    auctionAccount: {
      select: {
        id: true,
        platform: true,
      },
    },
    broker: {
      select: {
        id: true,
        brokerCode: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    },
    customer: {
      select: {
        id: true,
        customerCode: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    },
  } satisfies Prisma.VehicleInclude;

  private async resolveActorVisibility(
    actor: AuthUser,
    requestedDealerId?: string | null,
    requestedBrokerId?: string | null,
  ): Promise<VehicleVisibility | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      const ownedDealerIds = dealers.map((dealer) => dealer.id);

      if (
        ownedDealerIds.length === 0 ||
        (requestedDealerId && !ownedDealerIds.includes(requestedDealerId))
      ) {
        return { hasGrantAccess: false, ownedDealerIds: [] };
      }

      return {
        hasGrantAccess: true,
        ownedDealerIds,
      };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (
        !broker ||
        (requestedDealerId && broker.dealerId !== requestedDealerId) ||
        (requestedBrokerId && broker.id !== requestedBrokerId)
      ) {
        return { hasGrantAccess: false, hideUnscheduled: false };
      }

      const now = new Date();
      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: broker.dealerId,
          status: 'active' as const,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });

      const accessibleAuctionAccountIds = Array.from(
        new Set(grants.map((g) => g.auctionAccountId)),
      );

      return {
        hasGrantAccess: true,
        brokerId: broker.id,
        accessibleAuctionAccountIds,
        hideUnscheduled: false,
      };
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: {
          id: true,
          dealerId: true,
          policy: {
            select: {
              canSeeAuctionName: true,
              canSeeSellerName: true,
              canSeeMaxBid: true,
              canSeeUnscheduledVehicles: true,
            },
          },
        },
      });

      if (!customer || (requestedDealerId && customer.dealerId !== requestedDealerId)) {
        return {
          hasGrantAccess: false,
          accessibleAuctionAccountIds: [] as string[],
          hideUnscheduled: false,
        };
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: customer.dealerId,
          ...this.activeGrantWhere(),
          OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
        },
        select: {
          auctionAccountId: true,
        },
      });

      const accessibleAuctionAccountIds = Array.from(
        new Set(grants.map((grant) => grant.auctionAccountId)),
      );

      return {
        hasGrantAccess: accessibleAuctionAccountIds.length > 0,
        accessibleAuctionAccountIds,
        hideAuctionName: customer.policy ? !customer.policy.canSeeAuctionName : false,
        hideSellerName: customer.policy ? !customer.policy.canSeeSellerName : false,
        hideMaxBid: customer.policy ? !customer.policy.canSeeMaxBid : false,
        hideUnscheduled: customer.policy ? !customer.policy.canSeeUnscheduledVehicles : false,
      };
    }

    return null;
  }

  async create(dto: CreateVehicleDto): Promise<Vehicle> {
    await this.ensureRelations(dto.dealerId, dto.brokerId, dto.customerId, dto.auctionAccountId);

    const existingLot = await this.prisma.vehicle.findFirst({
      where: {
        dealerId: dto.dealerId,
        lotNumber: dto.lotNumber,
      },
    });

    if (existingLot) {
      throw new BadRequestException('Lot number already exists for this dealer');
    }

    return this.prisma.vehicle.create({
      data: dto,
    });
  }

  async findAll(query: VehicleQueryDto, actor?: AuthUser): Promise<PaginatedResponse<Vehicle>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const visibility = actor
      ? await this.resolveActorVisibility(actor, query.dealerId, query.brokerId)
      : null;

    if (visibility && !visibility.hasGrantAccess) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    const roleScopedDealerFilter = visibility?.ownedDealerIds
      ? query.dealerId
        ? query.dealerId
        : { in: visibility.ownedDealerIds }
      : query.dealerId;

    const roleScopedBrokerFilter = visibility?.brokerId ?? query.brokerId;

    const andFilters: Prisma.VehicleWhereInput[] = [];

    if (actor && actor.role !== Role.CUSTOMER && !query.status) {
      andFilters.push({
        OR: [{ purchase: { isNot: null } }, { status: 'won' }],
      });
    }

    if (search) {
      andFilters.push({
        OR: [
          { lotNumber: { contains: search, mode: 'insensitive' } },
          { make: { contains: search, mode: 'insensitive' } },
          { model: { contains: search, mode: 'insensitive' } },
          { vin: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
          { damage: { contains: search, mode: 'insensitive' } },
          { dealer: { is: { name: { contains: search, mode: 'insensitive' } } } },
          { broker: { is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } } } },
          {
            customer: { is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } } },
          },
        ],
      });
    }

    const where: Prisma.VehicleWhereInput = {
      status: query.status,
      dealerId: roleScopedDealerFilter,
      ...(visibility?.accessibleAuctionAccountIds?.length
        ? { auctionAccountId: { in: visibility.accessibleAuctionAccountIds } }
        : {}),
      brokerId: roleScopedBrokerFilter,
      customerId: query.customerId,
      platform: query.platform,
      ...(visibility?.hideUnscheduled ? { auctionDate: { not: null } } : {}),
      ...(andFilters.length ? { AND: andFilters } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        include: this.mobileVehicleInclude,
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return {
      data: data.map((vehicle) => this.applyVisibility(vehicle, visibility)),
      total,
      limit,
      offset,
    };
  }

  async findAllForUser(
    userId: string,
    query: VehicleQueryDto,
  ): Promise<PaginatedResponse<Vehicle>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, email: true },
    });
    if (!user) {
      return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
    }

    if (user.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findFirst({
        where: { userId },
        select: { id: true },
      });
      if (!customer) {
        return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
      }

      return this.findAll(
        { ...query, customerId: customer.id },
        {
          id: user.id,
          email: user.email,
          role: user.role as Role,
        },
      );
    }

    return this.findAll(query, {
      id: user.id,
      email: user.email,
      role: user.role as Role,
    });
  }

  async findOne(id: string): Promise<Vehicle> {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id } });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  async findOneDetailed(id: string, actor?: AuthUser) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        ...this.mobileVehicleInclude,
        purchase: {
          select: {
            id: true,
            finalPrice: true,
            fees: true,
            totalCost: true,
            createdAt: true,
            invoice: {
              select: {
                id: true,
                externalInvoiceNo: true,
                status: true,
                subtotal: true,
                fees: true,
                total: true,
                dueAt: true,
                issuedAt: true,
                paidAt: true,
                payments: {
                  where: {
                    status: 'posted',
                  },
                  select: {
                    amount: true,
                  },
                },
              },
            },
          },
        },
        bids: {
          orderBy: {
            createdAt: 'desc',
          },
          take: 10,
          select: {
            id: true,
            amount: true,
            status: true,
            createdAt: true,
            broker: {
              select: {
                id: true,
                user: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    let detailedVehicle = {
      ...vehicle,
      purchase: this.decoratePurchaseDetails(vehicle.purchase),
    };

    if (actor?.role === Role.DEALER) {
      const dealerVisibility = await this.resolveActorVisibility(actor, vehicle.dealerId);

      if (
        !dealerVisibility?.hasGrantAccess ||
        !dealerVisibility.ownedDealerIds?.includes(vehicle.dealerId)
      ) {
        throw new ForbiddenException('You do not have access to this vehicle view');
      }

      detailedVehicle = await this.refreshCopartVehicleDetails(detailedVehicle);

      return detailedVehicle;
    }

    if (actor?.role === Role.BROKER) {
      const brokerVisibility = await this.resolveActorVisibility(
        actor,
        vehicle.dealerId,
        vehicle.brokerId,
      );

      if (!brokerVisibility?.hasGrantAccess || brokerVisibility.brokerId !== vehicle.brokerId) {
        throw new ForbiddenException('You do not have access to this vehicle view');
      }

      detailedVehicle = await this.refreshCopartVehicleDetails(detailedVehicle);

      return detailedVehicle;
    }

    const visibility = actor ? await this.resolveActorVisibility(actor, vehicle.dealerId) : null;

    if (
      actor?.role === Role.CUSTOMER &&
      visibility &&
      (!visibility.hasGrantAccess ||
        !vehicle.auctionAccountId ||
        !visibility.accessibleAuctionAccountIds?.includes(vehicle.auctionAccountId))
    ) {
      throw new ForbiddenException(
        'You do not have an active auction account grant for this vehicle view',
      );
    }

    detailedVehicle = await this.refreshCopartVehicleDetails(detailedVehicle);

    return this.applyVisibility(detailedVehicle, visibility);
  }

  async findGallery(id: string, actor?: AuthUser) {
    const vehicle = (await this.findOneDetailed(id, actor)) as {
      id: string;
      auctionAccountId?: string | null;
      imageUrl?: string | null;
      imageUrls?: string[] | null;
      lotNumber?: string | null;
      platform?: string | null;
      sourceUrl?: string | null;
    };

    const persistedImages = this.collectGalleryImages(vehicle);

    if (
      vehicle.platform !== 'copart' ||
      !vehicle.auctionAccountId ||
      !vehicle.lotNumber ||
      persistedImages.length > 1
    ) {
      return { images: persistedImages };
    }

    try {
      const fallbackImages = await this.copartSessionService.fetchLotImageGallery(
        vehicle.auctionAccountId,
        vehicle.lotNumber,
        vehicle.sourceUrl,
      );

      const mergedImages = Array.from(new Set([...persistedImages, ...fallbackImages]));

      if (mergedImages.length > persistedImages.length) {
        void this.persistGalleryImages(vehicle.id, mergedImages).catch(() => undefined);
      }

      return {
        images: mergedImages,
      };
    } catch {
      return { images: persistedImages };
    }
  }

  async update(id: string, dto: UpdateVehicleDto): Promise<Vehicle> {
    const current = await this.findOne(id);

    if (dto.brokerId || dto.customerId || dto.auctionAccountId !== undefined) {
      await this.ensureRelations(
        current.dealerId,
        dto.brokerId ?? current.brokerId,
        dto.customerId ?? current.customerId,
        dto.auctionAccountId === undefined ? current.auctionAccountId : dto.auctionAccountId,
      );
    }

    if (dto.lotNumber && dto.lotNumber !== current.lotNumber) {
      const existingLot = await this.prisma.vehicle.findFirst({
        where: {
          dealerId: current.dealerId,
          lotNumber: dto.lotNumber,
          NOT: {
            id,
          },
        },
      });

      if (existingLot) {
        throw new BadRequestException('Lot number already exists for this dealer');
      }
    }

    return this.prisma.vehicle.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);

    await this.prisma.softDelete('vehicle', { id });
  }

  private async ensureRelations(
    dealerId: string,
    brokerId: string,
    customerId: string,
    auctionAccountId?: string | null,
  ): Promise<void> {
    const [dealer, broker, customer, auctionAccount] = await Promise.all([
      this.prisma.dealer.findUnique({ where: { id: dealerId, deletedAt: null } }),
      this.prisma.broker.findUnique({ where: { id: brokerId, deletedAt: null } }),
      this.prisma.customer.findUnique({ where: { id: customerId, deletedAt: null } }),
      auctionAccountId
        ? this.prisma.auctionAccount.findUnique({
            where: { id: auctionAccountId, deletedAt: null },
          })
        : null,
    ]);

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }

    if (!broker) {
      throw new BadRequestException('Broker does not exist');
    }

    if (!customer) {
      throw new BadRequestException('Customer does not exist');
    }

    if (broker.dealerId !== dealerId) {
      throw new BadRequestException('Broker is not assigned to this dealer');
    }

    if (customer.dealerId !== dealerId) {
      throw new BadRequestException('Customer is not assigned to this dealer');
    }

    if (auctionAccount && auctionAccount.dealerId !== dealerId) {
      throw new BadRequestException('Auction account is not assigned to this dealer');
    }
  }

  private applyVisibility<T extends object>(
    vehicle: T,
    visibility: {
      hasGrantAccess: boolean;
      hideAuctionName?: boolean;
      hideSellerName?: boolean;
      hideMaxBid?: boolean;
      hideUnscheduled?: boolean;
    } | null,
  ): T {
    if (!visibility || !visibility.hasGrantAccess) {
      return vehicle;
    }

    const nextVehicle = { ...vehicle } as Record<string, unknown>;

    if (visibility.hideAuctionName && 'saleTitle' in nextVehicle) {
      nextVehicle.saleTitle = null;
    }

    if (visibility.hideSellerName) {
      if ('sellerName' in nextVehicle) {
        nextVehicle.sellerName = null;
      }

      if ('sellerHighlights' in nextVehicle) {
        nextVehicle.sellerHighlights = [];
      }
    }

    if (visibility.hideMaxBid && Array.isArray(nextVehicle.bids)) {
      nextVehicle.bids = [];
    }

    return nextVehicle as T;
  }

  private decoratePurchaseDetails<T extends { invoice?: InvoiceSummarySource | null }>(
    purchase: T | null,
  ) {
    if (!purchase) {
      return purchase;
    }

    return {
      ...purchase,
      invoice: this.buildInvoiceSummary(purchase.invoice),
    };
  }

  private buildInvoiceSummary(invoice: InvoiceSummarySource | null | undefined) {
    if (!invoice) {
      return null;
    }

    const amountPaid = invoice.payments.reduce(
      (sum: number, payment: { amount: Prisma.Decimal | number | string }) => {
        return sum + Number(payment.amount);
      },
      0,
    );
    const total = Number(invoice.total ?? 0);
    const { payments, ...invoiceWithoutPayments } = invoice;

    return {
      ...invoiceWithoutPayments,
      amountPaid: Number(amountPaid.toFixed(2)),
      balanceDue: Number(Math.max(total - amountPaid, 0).toFixed(2)),
      paymentsCount: payments.length,
    };
  }
}
