import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CustomerPolicyQueryDto } from './dto/customer-policy-query.dto';
import { UpsertCustomerPolicyDto } from './dto/upsert-customer-policy.dto';

export type CustomerPolicyListItem = Prisma.CustomerAccountPolicyGetPayload<{
  include: {
    customer: { select: { id: true; customerCode: true; user: { select: { name: true } } } };
  };
}>;

@Injectable()
export class CustomerPoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async upsert(
    dto: UpsertCustomerPolicyDto,
    actorUserId?: string,
  ): Promise<CustomerPolicyListItem> {
    const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });

    if (!customer) {
      throw new BadRequestException('Customer does not exist');
    }

    const policy = await this.prisma.customerAccountPolicy.upsert({
      where: { customerId: dto.customerId },
      create: {
        customerId: dto.customerId,
        dealerId: customer.dealerId,
        maxBidAmount:
          dto.maxBidAmount === undefined ? undefined : new Prisma.Decimal(dto.maxBidAmount),
        maxActiveVehicles: dto.maxActiveVehicles,
        maxDailyBids: dto.maxDailyBids,
        allowLiveBidding: dto.allowLiveBidding,
        allowPreBidding: dto.allowPreBidding,
        requireBrokerApproval: dto.requireBrokerApproval,
        canSeeAuctionName: dto.canSeeAuctionName,
        canSeeSellerName: dto.canSeeSellerName,
        canSeeExactFees: dto.canSeeExactFees,
        canSeeMaxBid: dto.canSeeMaxBid,
        canSeeUnscheduledVehicles: dto.canSeeUnscheduledVehicles,
        notes: dto.notes,
      },
      update: {
        maxBidAmount:
          dto.maxBidAmount === undefined ? undefined : new Prisma.Decimal(dto.maxBidAmount),
        maxActiveVehicles: dto.maxActiveVehicles,
        maxDailyBids: dto.maxDailyBids,
        allowLiveBidding: dto.allowLiveBidding,
        allowPreBidding: dto.allowPreBidding,
        requireBrokerApproval: dto.requireBrokerApproval,
        canSeeAuctionName: dto.canSeeAuctionName,
        canSeeSellerName: dto.canSeeSellerName,
        canSeeExactFees: dto.canSeeExactFees,
        canSeeMaxBid: dto.canSeeMaxBid,
        canSeeUnscheduledVehicles: dto.canSeeUnscheduledVehicles,
        notes: dto.notes,
      },
      include: {
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    await this.activityService.record({
      dealerId: policy.dealerId,
      actorUserId,
      customerId: policy.customerId,
      type: 'policy_updated',
      title: 'Customer policy updated',
      body: `Bid and visibility controls were updated for customer ${policy.customer.customerCode ?? policy.customer.id}.`,
      metadata: {
        policyId: policy.id,
      },
    });

    return policy;
  }

  async findAll(query: CustomerPolicyQueryDto): Promise<PaginatedResponse<CustomerPolicyListItem>> {
    const { limit, offset } = normalizePagination(query);

    const where: Prisma.CustomerAccountPolicyWhereInput = {
      dealerId: query.dealerId,
      customerId: query.customerId,
    };

    const [data, total] = await Promise.all([
      this.prisma.customerAccountPolicy.findMany({
        where,
        include: {
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.customerAccountPolicy.count({ where }),
    ]);

    return { data, total, limit, offset };
  }

  async findOne(id: string): Promise<CustomerPolicyListItem> {
    const policy = await this.prisma.customerAccountPolicy.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    if (!policy) {
      throw new NotFoundException('Customer policy not found');
    }

    return policy;
  }
}
