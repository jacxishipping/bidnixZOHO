import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivityEvent, ActivityEventType, Prisma } from '@prisma/client';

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

  async findAll(query: ActivityQueryDto): Promise<PaginatedResponse<ActivityEvent>> {
    const { limit, offset } = normalizePagination(query);

    const where: Prisma.ActivityEventWhereInput = {
      dealerId: query.dealerId,
      brokerId: query.brokerId,
      customerId: query.customerId,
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