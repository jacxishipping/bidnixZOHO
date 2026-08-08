import { Injectable } from '@nestjs/common';
import { AccessGrantStatus, BidStatus, Prisma } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';

interface TimeSeriesRow {
  day: Date;
  total: bigint | number;
}

export interface DashboardAnalytics {
  overview: {
    totalDealers: number;
    totalBrokers: number;
    bidsToday: number;
    winsToday: number;
  };
  charts: {
    bidsOverTime: Array<{ date: string; bids: number }>;
    winsVsLosses: {
      wins: number;
      losses: number;
    };
  };
}

export interface BrokerGrantOverview {
  activeGrantsCount: number;
  customersWithGrants: number;
  accountsShared: number;
  suspendedGrantsCount: number;
  revokedGrantsCount: number;
}

const CACHE_TTL_MS = 30_000; // 30 seconds

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

@Injectable()
export class AnalyticsService {
  private readonly cache = new Map<string, CacheEntry<DashboardAnalytics>>();

  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(actor: AuthUser): Promise<DashboardAnalytics> {
    const cacheKey = `dashboard:${actor.id}:${actor.role}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const result = await this.computeDashboard(actor);
    this.cache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });

    // Evict expired entries periodically to prevent memory leaks
    if (this.cache.size > 100) {
      const now = Date.now();
      for (const [key, entry] of this.cache) {
        if (entry.expiresAt <= now) {
          this.cache.delete(key);
        }
      }
    }

    return result;
  }

  private async computeDashboard(actor: AuthUser): Promise<DashboardAnalytics> {
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);

    const dealerIds = await this.resolveDealerIds(actor);
    const accountIds = await this.resolveAccessibleAuctionAccountIds(actor, dealerIds);

    if (actor.role === Role.DEALER && dealerIds !== null && dealerIds.length === 0) {
      return this.emptyDashboard();
    }

    if ((actor.role === Role.BROKER || actor.role === Role.CUSTOMER) && accountIds.length === 0) {
      return this.emptyDashboard();
    }

    const bidScope =
      accountIds.length > 0
        ? {
            vehicle: {
              auctionAccountId: {
                in: accountIds,
              },
            },
          }
        : dealerIds
          ? {
              vehicle: {
                dealerId: {
                  in: dealerIds,
                },
              },
            }
          : undefined;

    const [totalDealers, totalBrokers, bidsToday, winsToday, bidsOverTimeRaw, winsLosses] =
      await Promise.all([
        dealerIds ? dealerIds.length : this.prisma.dealer.count(),
        this.prisma.broker.count({
          where: dealerIds
            ? {
                dealerId: {
                  in: dealerIds,
                },
              }
            : undefined,
        }),
        this.prisma.bid.count({
          where: {
            ...bidScope,
            createdAt: {
              gte: todayStart,
            },
          },
        }),
        this.prisma.bid.count({
          where: {
            ...bidScope,
            status: BidStatus.won,
            createdAt: {
              gte: todayStart,
            },
          },
        }),
        this.getBidsOverTimeRows(dealerIds, accountIds),
        this.prisma.bid.groupBy({
          by: ['status'],
          where: {
            ...bidScope,
            status: {
              in: [BidStatus.won, BidStatus.lost, BidStatus.outbid],
            },
          },
          _count: {
            _all: true,
          },
        }),
      ]);

    const wins = winsLosses.find((row) => row.status === BidStatus.won)?._count._all ?? 0;
    const losses = winsLosses
      .filter((row) => row.status === BidStatus.lost || row.status === BidStatus.outbid)
      .reduce((sum, row) => sum + row._count._all, 0);

    const bidsOverTime = this.fillMissingDays(bidsOverTimeRaw, 14);

    return {
      overview: {
        totalDealers,
        totalBrokers,
        bidsToday,
        winsToday,
      },
      charts: {
        bidsOverTime,
        winsVsLosses: {
          wins,
          losses,
        },
      },
    };
  }

  private async resolveDealerIds(actor: AuthUser): Promise<string[] | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: {
          ownerId: actor.id,
        },
        select: {
          id: true,
        },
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

  private async getBidsOverTimeRows(
    dealerIds: string[] | null,
    accountIds: string[],
  ): Promise<TimeSeriesRow[]> {
    if (accountIds.length > 0) {
      return this.prisma.$queryRaw<TimeSeriesRow[]>(Prisma.sql`
        SELECT
          DATE_TRUNC('day', bid."createdAt") AS day,
          COUNT(*)::bigint AS total
        FROM "Bid" AS bid
        INNER JOIN "Vehicle" AS vehicle ON vehicle."id" = bid."vehicleId"
        WHERE vehicle."auctionAccountId" IN (${Prisma.join(accountIds.map((id) => Prisma.sql`${id}::uuid`))})
          AND vehicle."deletedAt" IS NULL
          AND bid."createdAt" >= NOW() - INTERVAL '13 days'
        GROUP BY DATE_TRUNC('day', bid."createdAt")
        ORDER BY day ASC
      `);
    }

    if (dealerIds && dealerIds.length === 0) {
      return [];
    }

    if (!dealerIds) {
      return this.prisma.$queryRaw<TimeSeriesRow[]>(Prisma.sql`
        SELECT
          DATE_TRUNC('day', bid."createdAt") AS day,
          COUNT(*)::bigint AS total
        FROM "Bid" AS bid
        WHERE bid."createdAt" >= NOW() - INTERVAL '13 days'
        GROUP BY DATE_TRUNC('day', bid."createdAt")
        ORDER BY day ASC
      `);
    }

    return this.prisma.$queryRaw<TimeSeriesRow[]>(Prisma.sql`
      SELECT
        DATE_TRUNC('day', bid."createdAt") AS day,
        COUNT(*)::bigint AS total
      FROM "Bid" AS bid
      INNER JOIN "Vehicle" AS vehicle ON vehicle."id" = bid."vehicleId"
      WHERE vehicle."dealerId" IN (${Prisma.join(dealerIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND vehicle."deletedAt" IS NULL
        AND bid."createdAt" >= NOW() - INTERVAL '13 days'
      GROUP BY DATE_TRUNC('day', bid."createdAt")
      ORDER BY day ASC
    `);
  }

  private async resolveAccessibleAuctionAccountIds(
    actor: AuthUser,
    dealerIds: string[] | null,
  ): Promise<string[]> {
    if (actor.role === Role.ADMIN || actor.role === Role.DEALER) {
      return [];
    }

    if (!dealerIds || dealerIds.length === 0) {
      return [];
    }

    const now = new Date();

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });
      if (!broker) {
        return [];
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: { in: dealerIds },
          status: AccessGrantStatus.active,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });

      return Array.from(new Set(grants.map((grant) => grant.auctionAccountId)));
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: { id: true },
    });
    if (!customer) {
      return [];
    }

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        dealerId: { in: dealerIds },
        status: AccessGrantStatus.active,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
        OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
      },
      select: { auctionAccountId: true },
    });

    return Array.from(new Set(grants.map((grant) => grant.auctionAccountId)));
  }

  async getBrokerGrantOverview(actor: AuthUser): Promise<BrokerGrantOverview> {
    const now = new Date();
    const dealerScope = await this.resolveDealerIds(actor);
    const dealerIds = dealerScope ?? [];

    if (dealerIds.length === 0 && actor.role !== Role.ADMIN) {
      return {
        activeGrantsCount: 0,
        customersWithGrants: 0,
        accountsShared: 0,
        suspendedGrantsCount: 0,
        revokedGrantsCount: 0,
      };
    }

    const whereBase = dealerIds.length > 0 ? { dealerId: { in: dealerIds } } : {};

    const [active, suspended, revoked] = await Promise.all([
      this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          ...whereBase,
          status: AccessGrantStatus.active,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
        },
        select: { customerId: true, auctionAccountId: true },
      }),
      this.prisma.auctionAccountAccessGrant.count({
        where: { ...whereBase, status: AccessGrantStatus.suspended },
      }),
      this.prisma.auctionAccountAccessGrant.count({
        where: { ...whereBase, status: AccessGrantStatus.revoked },
      }),
    ]);

    const uniqueCustomers = new Set(active.filter((g) => g.customerId).map((g) => g.customerId!));
    const uniqueAccounts = new Set(active.map((g) => g.auctionAccountId));

    return {
      activeGrantsCount: active.length,
      customersWithGrants: uniqueCustomers.size,
      accountsShared: uniqueAccounts.size,
      suspendedGrantsCount: suspended,
      revokedGrantsCount: revoked,
    };
  }

  private emptyDashboard(): DashboardAnalytics {
    return {
      overview: {
        totalDealers: 0,
        totalBrokers: 0,
        bidsToday: 0,
        winsToday: 0,
      },
      charts: {
        bidsOverTime: this.fillMissingDays([], 14),
        winsVsLosses: {
          wins: 0,
          losses: 0,
        },
      },
    };
  }

  private fillMissingDays(
    rows: TimeSeriesRow[],
    days: number,
  ): Array<{ date: string; bids: number }> {
    const now = new Date();
    const result: Array<{ date: string; bids: number }> = [];
    const rowMap = new Map(
      rows.map((row) => [new Date(row.day).toISOString().slice(0, 10), Number(row.total)]),
    );

    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date(now);
      date.setUTCDate(now.getUTCDate() - i);
      const key = date.toISOString().slice(0, 10);

      result.push({
        date: key,
        bids: rowMap.get(key) ?? 0,
      });
    }

    return result;
  }
}
