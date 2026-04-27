import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityEvent, ActivityEventType, Prisma } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PaginatedResponse, normalizePagination } from '../../common/pagination/pagination-query.dto';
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

@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveActorScope(actor: AuthUser, requestedDealerId?: string, requestedBrokerId?: string, requestedCustomerId?: string) {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      const dealerIds = dealers.map((dealer) => dealer.id);

      if (dealerIds.length === 0 || (requestedDealerId && !dealerIds.includes(requestedDealerId))) {
        return { hasAccess: false, dealerIds: [] as string[] };
      }

      return { hasAccess: true, dealerIds };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker || (requestedDealerId && broker.dealerId !== requestedDealerId) || (requestedBrokerId && broker.id !== requestedBrokerId)) {
        return { hasAccess: false, brokerId: null as string | null, dealerIds: [] as string[] };
      }

      return { hasAccess: true, brokerId: broker.id, dealerIds: [broker.dealerId] };
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!customer || (requestedDealerId && customer.dealerId !== requestedDealerId) || (requestedCustomerId && customer.id !== requestedCustomerId)) {
        return { hasAccess: false, customerId: null as string | null, dealerIds: [] as string[] };
      }

      return { hasAccess: true, customerId: customer.id, dealerIds: [customer.dealerId] };
    }

    return null;
  }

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

  async findAll(query: ActivityQueryDto, actor?: AuthUser): Promise<PaginatedResponse<ActivityEvent>> {
    const { limit, offset } = normalizePagination(query);
    const scope = actor ? await this.resolveActorScope(actor, query.dealerId, query.brokerId, query.customerId) : null;

    if (scope && !scope.hasAccess) {
      return { data: [], total: 0, limit, offset };
    }

    const where: Prisma.ActivityEventWhereInput = {
      dealerId: scope && 'dealerIds' in scope && scope.dealerIds
        ? query.dealerId ?? { in: scope.dealerIds }
        : query.dealerId,
      brokerId: scope && 'brokerId' in scope && scope.brokerId
        ? scope.brokerId
        : query.brokerId,
      customerId: scope && 'customerId' in scope && scope.customerId
        ? scope.customerId
        : query.customerId,
      vehicleId: query.vehicleId,
      invoiceId: query.invoiceId,
      type: query.type,
    };

    const [data, total] = await Promise.all([
      this.prisma.activityEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.activityEvent.count({ where }),
    ]);

    return { data, total, limit, offset };
  }

  async findOne(id: string): Promise<ActivityEvent> {
    const activity = await this.prisma.activityEvent.findUnique({ where: { id } });

    if (!activity) {
      throw new NotFoundException('Activity event not found');
    }

    return activity;
  }
}