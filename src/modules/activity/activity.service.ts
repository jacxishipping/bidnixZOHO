import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityEvent, ActivityEventType, Prisma } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';

import { ActivityQueryDto } from './dto/activity-query.dto';

export interface RecordActivityEventInput {
  dealerId?: string;
  actorUserId?: string;
  brokerId?: string | null;
  customerId?: string | null;
  auctionAccountId?: string;
  vehicleId?: string;
  bidId?: string;
  invoiceId?: string;
  type: ActivityEventType;
  title: string;
  body?: string;
  metadata?: Prisma.InputJsonValue;
}

export type ActivityActorSummary = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type ActivityReference = {
  id: string;
  kind: 'auctionAccount' | 'bid' | 'broker' | 'customer' | 'dealer' | 'vehicle';
  label: string;
};

export type ActivityFeedItem = ActivityEvent & {
  actor: ActivityActorSummary | null;
  references: ActivityReference[];
};

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: RecordActivityEventInput): Promise<ActivityEvent> {
    return this.prisma.activityEvent.create({
      data: {
        dealerId: input.dealerId ?? undefined,
        actorUserId: input.actorUserId,
        brokerId: input.brokerId ?? undefined,
        customerId: input.customerId ?? undefined,
        auctionAccountId: input.auctionAccountId,
        vehicleId: input.vehicleId,
        bidId: input.bidId,
        invoiceId: input.invoiceId,
        type: input.type,
        title: input.title,
        body: input.body,
        metadata: input.metadata,
      },
    });
  }

  async findAll(
    query: ActivityQueryDto,
    actor?: AuthUser,
  ): Promise<PaginatedResponse<ActivityFeedItem>> {
    const { limit, offset } = normalizePagination(query);
    const baseWhere: Prisma.ActivityEventWhereInput = {
      dealerId: query.dealerId,
      auctionAccountId: query.auctionAccountId,
      brokerId: query.brokerId,
      customerId: query.customerId,
      vehicleId: query.vehicleId,
      invoiceId: query.invoiceId,
      type: query.type,
    };

    const where = await this.buildAccessWhere(baseWhere, actor);

    const [data, total] = await Promise.all([
      this.prisma.activityEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.activityEvent.count({ where }),
    ]);

    const hydrated = await this.hydrateEvents(data);

    return { data: hydrated, total, limit, offset };
  }

  async findOne(id: string, actor?: AuthUser): Promise<ActivityFeedItem> {
    const where = await this.buildAccessWhere({ id }, actor);
    const activity = await this.prisma.activityEvent.findFirst({ where });

    if (!activity) {
      throw new NotFoundException('Activity event not found');
    }

    return (await this.hydrateEvents([activity]))[0];
  }

  private async buildAccessWhere(
    baseWhere: Prisma.ActivityEventWhereInput,
    actor?: AuthUser,
  ): Promise<Prisma.ActivityEventWhereInput> {
    if (!actor || actor.role === Role.ADMIN) {
      return baseWhere;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      return {
        AND: [baseWhere, { dealerId: { in: dealers.map((dealer) => dealer.id) } }],
      };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true },
      });

      return {
        AND: [
          baseWhere,
          broker
            ? { OR: [{ brokerId: broker.id }, { actorUserId: actor.id }] }
            : { actorUserId: actor.id },
        ],
      };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: { id: true },
    });

    return {
      AND: [
        baseWhere,
        customer
          ? { OR: [{ customerId: customer.id }, { actorUserId: actor.id }] }
          : { actorUserId: actor.id },
      ],
    };
  }

  private async hydrateEvents(events: ActivityEvent[]): Promise<ActivityFeedItem[]> {
    const actorIds = this.collectIds(events.map((event) => event.actorUserId));
    const dealerIds = this.collectIds(events.map((event) => event.dealerId));
    const brokerIds = this.collectIds(events.map((event) => event.brokerId));
    const customerIds = this.collectIds(events.map((event) => event.customerId));
    const auctionAccountIds = this.collectIds(events.map((event) => event.auctionAccountId));
    const vehicleIds = this.collectIds(events.map((event) => event.vehicleId));
    const bidIds = this.collectIds(events.map((event) => event.bidId));

    const [actors, dealers, brokers, customers, auctionAccounts, vehicles, bids] =
      await Promise.all([
        actorIds.length > 0
          ? this.prisma.user.findMany({
              where: { id: { in: actorIds } },
              select: { id: true, name: true, email: true, role: true },
            })
          : Promise.resolve([]),
        dealerIds.length > 0
          ? this.prisma.dealer.findMany({
              where: { id: { in: dealerIds } },
              select: { id: true, name: true },
            })
          : Promise.resolve([]),
        brokerIds.length > 0
          ? this.prisma.broker.findMany({
              where: { id: { in: brokerIds } },
              select: { id: true, brokerCode: true, user: { select: { name: true } } },
            })
          : Promise.resolve([]),
        customerIds.length > 0
          ? this.prisma.customer.findMany({
              where: { id: { in: customerIds } },
              select: { id: true, customerCode: true, user: { select: { name: true } } },
            })
          : Promise.resolve([]),
        auctionAccountIds.length > 0
          ? this.prisma.auctionAccount.findMany({
              where: { id: { in: auctionAccountIds } },
              select: { id: true, platform: true, status: true },
            })
          : Promise.resolve([]),
        vehicleIds.length > 0
          ? this.prisma.vehicle.findMany({
              where: { id: { in: vehicleIds } },
              select: { id: true, lotNumber: true, year: true, make: true, model: true },
            })
          : Promise.resolve([]),
        bidIds.length > 0
          ? this.prisma.bid.findMany({
              where: { id: { in: bidIds } },
              select: { id: true, amount: true, status: true },
            })
          : Promise.resolve([]),
      ]);

    const actorMap = new Map(actors.map((actor) => [actor.id, actor] as const));
    const dealerMap = new Map(dealers.map((dealer) => [dealer.id, dealer] as const));
    const brokerMap = new Map(brokers.map((broker) => [broker.id, broker] as const));
    const customerMap = new Map(customers.map((customer) => [customer.id, customer] as const));
    const auctionAccountMap = new Map(
      auctionAccounts.map((account) => [account.id, account] as const),
    );
    const vehicleMap = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle] as const));
    const bidMap = new Map(bids.map((bid) => [bid.id, bid] as const));

    return events.map((event) => {
      const actor = event.actorUserId ? (actorMap.get(event.actorUserId) ?? null) : null;
      const references: ActivityReference[] = [];
      const metadata =
        event.metadata && typeof event.metadata === 'object' && !Array.isArray(event.metadata)
          ? (event.metadata as Record<string, unknown>)
          : null;

      if (event.dealerId) {
        const dealer = dealerMap.get(event.dealerId);
        references.push({
          id: event.dealerId,
          kind: 'dealer',
          label: dealer?.name ?? `Dealer ${event.dealerId.slice(0, 8)}`,
        });
      }

      if (event.brokerId) {
        const broker = brokerMap.get(event.brokerId);
        references.push({
          id: event.brokerId,
          kind: 'broker',
          label: broker
            ? `${broker.user.name}${broker.brokerCode ? ` (${broker.brokerCode})` : ''}`
            : `Broker ${event.brokerId.slice(0, 8)}`,
        });
      }

      if (event.customerId) {
        const customer = customerMap.get(event.customerId);
        references.push({
          id: event.customerId,
          kind: 'customer',
          label: customer
            ? `${customer.user.name}${customer.customerCode ? ` (${customer.customerCode})` : ''}`
            : `Customer ${event.customerId.slice(0, 8)}`,
        });
      }

      if (event.auctionAccountId) {
        const auctionAccount = auctionAccountMap.get(event.auctionAccountId);
        references.push({
          id: event.auctionAccountId,
          kind: 'auctionAccount',
          label: auctionAccount
            ? `${String(auctionAccount.platform).toUpperCase()} account (${auctionAccount.status})`
            : `Account ${event.auctionAccountId.slice(0, 8)}`,
        });
      }

      if (event.vehicleId) {
        const vehicle = vehicleMap.get(event.vehicleId);
        const vehicleLabel = vehicle
          ? [vehicle.year, vehicle.make, vehicle.model]
              .filter((value): value is string | number => Boolean(value))
              .join(' ') || `Lot ${vehicle.lotNumber}`
          : `Vehicle ${event.vehicleId.slice(0, 8)}`;
        references.push({
          id: event.vehicleId,
          kind: 'vehicle',
          label: vehicle ? `Lot ${vehicle.lotNumber} • ${vehicleLabel}` : vehicleLabel,
        });
      }

      if (event.bidId) {
        const bid = bidMap.get(event.bidId);
        references.push({
          id: event.bidId,
          kind: 'bid',
          label: bid
            ? `$${Number(bid.amount).toLocaleString('en-US')} bid (${bid.status})`
            : `Bid ${event.bidId.slice(0, 8)}`,
        });
      }

      if (!event.vehicleId && event.type.startsWith('watchlist_')) {
        const lotNumber = typeof metadata?.lotNumber === 'string' ? metadata.lotNumber : null;
        const platform = typeof metadata?.platform === 'string' ? metadata.platform : null;
        const saleTitle = typeof metadata?.saleTitle === 'string' ? metadata.saleTitle : null;

        if (lotNumber && platform) {
          references.push({
            id: `${platform}:${lotNumber}`,
            kind: 'vehicle',
            label: saleTitle
              ? `${saleTitle} • ${platform.toUpperCase()} lot ${lotNumber}`
              : `${platform.toUpperCase()} lot ${lotNumber}`,
          });
        }
      }

      return {
        ...event,
        actor: actor
          ? {
              id: actor.id,
              name: actor.name,
              email: actor.email,
              role: actor.role,
            }
          : null,
        references,
      };
    });
  }

  private collectIds(ids: Array<string | null | undefined>): string[] {
    return Array.from(new Set(ids.filter((value): value is string => Boolean(value))));
  }
}
