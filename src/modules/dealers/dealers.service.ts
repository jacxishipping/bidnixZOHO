import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ActivityEventType, Prisma, Role } from '@prisma/client';

import { PaginatedResponse, normalizePagination } from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CreateDealerDto } from './dto/create-dealer.dto';
import { DealerQueryDto } from './dto/dealer-query.dto';
import { UpdateDealerDto } from './dto/update-dealer.dto';

export interface DealerRecord {
  id: string;
  name: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
  owner: {
    id: string;
    name: string;
    email: string;
    role: Role;
  };
}

const dealerInclude = {
  owner: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  },
} as const;

@Injectable()
export class DealersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async create(dto: CreateDealerDto, actorUserId: string): Promise<DealerRecord> {
    const existingOwner = await this.prisma.user.findUnique({
      where: { email: dto.ownerEmail },
    });

    if (existingOwner) {
      throw new BadRequestException('Owner email is already registered');
    }

    const hashedPassword = await bcrypt.hash(dto.ownerPassword, 10);

    const dealer = await this.prisma.$transaction(async (transaction) => {
      const owner = await transaction.user.create({
        data: {
          name: dto.ownerName,
          email: dto.ownerEmail,
          password: hashedPassword,
          role: Role.dealer,
        },
      });

      return transaction.dealer.create({
        data: {
          name: dto.name,
          ownerId: owner.id,
        },
        include: dealerInclude,
      });
    });

    await this.activityService.record({
      dealerId: dealer.id,
      actorUserId,
      type: ActivityEventType.dealer_created,
      title: `Dealer "${dealer.name}" created`,
      metadata: { dealerName: dealer.name, ownerEmail: dto.ownerEmail },
    });

    return dealer;
  }

  async findAll(query: DealerQueryDto): Promise<PaginatedResponse<DealerRecord>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const where: Prisma.DealerWhereInput = {
      ownerId: query.ownerId,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { owner: { name: { contains: search, mode: 'insensitive' as const } } },
              { owner: { email: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.dealer.findMany({
        where,
        include: dealerInclude,
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.dealer.count({ where }),
    ]);

    return {
      data,
      total,
      limit,
      offset,
    };
  }

  async findOne(id: string): Promise<DealerRecord> {
    const dealer = await this.prisma.dealer.findUnique({ where: { id }, include: dealerInclude });

    if (!dealer) {
      throw new NotFoundException('Dealer not found');
    }

    return dealer;
  }

  async update(id: string, dto: UpdateDealerDto, actorUserId: string): Promise<DealerRecord> {
    await this.findOne(id);

    if (dto.ownerId) {
      await this.ensureValidOwner(dto.ownerId);
    }

    const dealer = await this.prisma.dealer.update({
      where: { id },
      data: dto,
      include: dealerInclude,
    });

    await this.activityService.record({
      dealerId: id,
      actorUserId,
      type: ActivityEventType.dealer_updated,
      title: `Dealer "${dealer.name}" updated`,
      metadata: { changes: dto } as any,
    });

    return dealer;
  }

  async remove(id: string, actorUserId: string): Promise<void> {
    const dealer = await this.findOne(id);

    const wonBids = await this.prisma.bid.count({
      where: {
        vehicle: { dealerId: id },
        status: 'won',
      },
    });
    if (wonBids > 0) {
      throw new BadRequestException(
        `Cannot delete dealer with ${wonBids} won bid(s). Resolve purchases first.`,
      );
    }

    await this.prisma.softDelete('dealer', { id });

    await this.activityService.record({
      dealerId: id,
      actorUserId,
      type: ActivityEventType.dealer_deleted,
      title: `Dealer "${dealer.name}" deleted`,
    });
  }

  private async ensureValidOwner(ownerId: string): Promise<void> {
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId } });

    if (!owner) {
      throw new BadRequestException('Owner user does not exist');
    }

    if (owner.role !== Role.dealer) {
      throw new BadRequestException('Owner user must have dealer role');
    }
  }
}
