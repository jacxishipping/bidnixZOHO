import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ActivityEventType, BidStatus, Dealer, Role, User } from '@prisma/client';

import { Role as AppRole } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { BrokerQueryDto } from './dto/broker-query.dto';
import { CreateBrokerDto } from './dto/create-broker.dto';
import { UpdateBrokerDto } from './dto/update-broker.dto';

interface BrokerPerformance {
  totalBids: number;
  winRate: number;
}

interface BrokerBaseData {
  id: string;
  brokerCode: string;
  dealerId: string;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  user: Pick<User, 'id' | 'name' | 'email' | 'role'>;
  dealer: Pick<Dealer, 'id' | 'name'>;
}

export interface EnrichedBroker extends BrokerBaseData {
  performance: BrokerPerformance;
}

@Injectable()
export class BrokersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  private async resolveActorScope(actor: AuthUser, requestedDealerId?: string) {
    if (actor.role === AppRole.ADMIN) {
      return null;
    }

    if (actor.role === AppRole.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      const dealerIds = dealers.map((dealer) => dealer.id);

      if (dealerIds.length === 0 || (requestedDealerId && !dealerIds.includes(requestedDealerId))) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          dealerId: requestedDealerId ?? { in: dealerIds },
        },
      };
    }

    if (actor.role === AppRole.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      if (!broker || (requestedDealerId && broker.dealerId !== requestedDealerId)) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          dealerId: broker.dealerId,
        },
      };
    }

    if (actor.role === AppRole.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      if (!customer || (requestedDealerId && customer.dealerId !== requestedDealerId)) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          dealerId: customer.dealerId,
        },
      };
    }

    return { hasAccess: false };
  }

  async create(dto: CreateBrokerDto, actorUserId: string): Promise<EnrichedBroker> {
    await this.ensureDealerExists(dto.dealerId);
    await this.ensureBrokerEmailAvailable(dto.email);

    const brokerCode = await this.generateUniqueBrokerCode();
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const broker = await this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          password: hashedPassword,
          role: Role.broker,
        },
      });

      return transaction.broker.create({
        data: {
          brokerCode,
          userId: user.id,
          dealerId: dto.dealerId,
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
          dealer: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      });
    });

    await this.activityService.record({
      dealerId: dto.dealerId,
      actorUserId,
      type: ActivityEventType.broker_created,
      title: `Broker "${dto.name}" created`,
      metadata: { brokerCode, brokerEmail: dto.email },
    });

    return {
      ...broker,
      performance: {
        totalBids: 0,
        winRate: 0,
      },
    };
  }

  async findAll(
    query: BrokerQueryDto,
    actor?: AuthUser,
  ): Promise<PaginatedResponse<EnrichedBroker>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const scope = actor ? await this.resolveActorScope(actor, query.dealerId) : null;

    if (scope && !scope.hasAccess) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    const where = {
      ...(scope?.where ?? (query.dealerId ? { dealerId: query.dealerId } : {})),
      ...(search
        ? {
            OR: [
              { id: { contains: search, mode: 'insensitive' as const } },
              { userId: { contains: search, mode: 'insensitive' as const } },
              { dealerId: { contains: search, mode: 'insensitive' as const } },
              { user: { name: { contains: search, mode: 'insensitive' as const } } },
              { user: { email: { contains: search, mode: 'insensitive' as const } } },
              { dealer: { name: { contains: search, mode: 'insensitive' as const } } },
              { brokerCode: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [brokers, total] = await Promise.all([
      this.prisma.broker.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
          dealer: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.broker.count({ where }),
    ]);

    if (brokers.length === 0) {
      return {
        data: [],
        total,
        limit,
        offset,
      };
    }

    const brokerIds = brokers.map((broker) => broker.id);

    const [totalBidsByBroker, wonBidsByBroker] = await Promise.all([
      this.prisma.bid.groupBy({
        by: ['brokerId'],
        where: {
          brokerId: {
            in: brokerIds,
          },
        },
        _count: {
          _all: true,
        },
      }),
      this.prisma.bid.groupBy({
        by: ['brokerId'],
        where: {
          brokerId: {
            in: brokerIds,
          },
          status: BidStatus.won,
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    const totalMap = new Map(totalBidsByBroker.map((item) => [item.brokerId, item._count._all]));
    const wonMap = new Map(wonBidsByBroker.map((item) => [item.brokerId, item._count._all]));

    const data = brokers.map((broker) => {
      const totalBids = totalMap.get(broker.id) ?? 0;
      const wonBids = wonMap.get(broker.id) ?? 0;

      return {
        ...broker,
        performance: {
          totalBids,
          winRate: totalBids === 0 ? 0 : Number(((wonBids / totalBids) * 100).toFixed(2)),
        },
      };
    });

    return {
      data,
      total,
      limit,
      offset,
    };
  }

  async findOne(id: string, actor?: AuthUser): Promise<EnrichedBroker> {
    const scope = actor ? await this.resolveActorScope(actor) : null;

    if (scope && !scope.hasAccess) {
      throw new NotFoundException('Broker not found');
    }

    const broker = await this.prisma.broker.findFirst({
      where: {
        id,
        ...(scope?.hasAccess ? scope.where : {}),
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
        dealer: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!broker) {
      throw new NotFoundException('Broker not found');
    }

    const [totalBids, wonBids] = await Promise.all([
      this.prisma.bid.count({ where: { brokerId: id } }),
      this.prisma.bid.count({ where: { brokerId: id, status: BidStatus.won } }),
    ]);

    return {
      ...broker,
      performance: {
        totalBids,
        winRate: totalBids === 0 ? 0 : Number(((wonBids / totalBids) * 100).toFixed(2)),
      },
    };
  }

  async update(id: string, dto: UpdateBrokerDto, actorUserId: string): Promise<EnrichedBroker> {
    const current = await this.findOne(id);

    if (dto.userId && dto.userId !== current.userId) {
      await this.ensureValidUser(dto.userId);
    }

    if (dto.dealerId && dto.dealerId !== current.dealerId) {
      await this.ensureDealerExists(dto.dealerId);
    }

    await this.prisma.broker.update({
      where: { id },
      data: {
        ...(dto.userId ? { userId: dto.userId } : {}),
        ...(dto.dealerId ? { dealerId: dto.dealerId } : {}),
      },
    });

    await this.activityService.record({
      dealerId: current.dealerId,
      actorUserId,
      type: ActivityEventType.broker_updated,
      title: `Broker "${current.user.name}" updated`,
      metadata: { changes: dto } as any,
    });

    return this.findOne(id);
  }

  async remove(id: string, actorUserId: string): Promise<void> {
    const broker = await this.findOne(id);

    const wonBids = await this.prisma.bid.count({
      where: {
        brokerId: id,
        status: 'won',
      },
    });
    if (wonBids > 0) {
      throw new BadRequestException(
        `Cannot delete broker with ${wonBids} won bid(s). Resolve purchases first.`,
      );
    }

    await this.prisma.softDelete('broker', { id });

    await this.activityService.record({
      dealerId: broker.dealerId,
      actorUserId,
      type: ActivityEventType.broker_deleted,
      title: `Broker "${broker.user.name}" deleted`,
    });
  }

  private async ensureValidUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new BadRequestException('Broker user does not exist');
    }

    if (user.role !== Role.broker) {
      throw new BadRequestException('Selected user must have broker role');
    }
  }

  private async ensureBrokerEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { email } });

    if (existing) {
      throw new BadRequestException('Broker email is already registered');
    }
  }

  private async generateUniqueBrokerCode(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const brokerCode = Math.floor(10000000 + Math.random() * 90000000).toString();
      const existing = await this.prisma.broker.findUnique({ where: { brokerCode } });

      if (!existing) {
        return brokerCode;
      }
    }

    throw new BadRequestException('Unable to allocate broker code. Please retry.');
  }

  private async ensureDealerExists(dealerId: string): Promise<void> {
    const dealer = await this.prisma.dealer.findUnique({ where: { id: dealerId } });

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }
  }
}
