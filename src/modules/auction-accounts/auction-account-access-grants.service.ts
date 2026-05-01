import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { PaginatedResponse, normalizePagination } from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { AuctionAccountAccessGrantQueryDto } from './dto/auction-account-access-grant-query.dto';
import { CreateAuctionAccountAccessGrantDto } from './dto/create-auction-account-access-grant.dto';
import { UpdateAuctionAccountAccessGrantDto } from './dto/update-auction-account-access-grant.dto';

export type AuctionAccountAccessGrantListItem = Prisma.AuctionAccountAccessGrantGetPayload<{
  include: {
    auctionAccount: { select: { id: true; platform: true; status: true } };
    broker: { select: { id: true; brokerCode: true; user: { select: { name: true } } } };
    customer: { select: { id: true; customerCode: true; user: { select: { name: true } } } };
  };
}>;

@Injectable()
export class AuctionAccountAccessGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async create(dto: CreateAuctionAccountAccessGrantDto, grantedByUserId?: string): Promise<AuctionAccountAccessGrantListItem> {
    const assigneeCount = Number(Boolean(dto.brokerId)) + Number(Boolean(dto.customerId));
    if (assigneeCount !== 1) {
      throw new BadRequestException('Exactly one of brokerId or customerId is required');
    }

    const [account, broker, customer] = await Promise.all([
      this.prisma.auctionAccount.findUnique({ where: { id: dto.auctionAccountId } }),
      dto.brokerId ? this.prisma.broker.findUnique({ where: { id: dto.brokerId } }) : null,
      dto.customerId ? this.prisma.customer.findUnique({ where: { id: dto.customerId } }) : null,
    ]);

    if (!account) {
      throw new BadRequestException('Auction account does not exist');
    }

    if (broker && broker.dealerId !== account.dealerId) {
      throw new BadRequestException('Broker must belong to the same dealer as the auction account');
    }

    if (customer && customer.dealerId !== account.dealerId) {
      throw new BadRequestException('Customer must belong to the same dealer as the auction account');
    }

    const logoutCodeHash = dto.logoutCode ? await bcrypt.hash(dto.logoutCode, 10) : undefined;

    const grant = await this.prisma.auctionAccountAccessGrant.create({
      data: {
        auctionAccountId: dto.auctionAccountId,
        dealerId: account.dealerId,
        brokerId: dto.brokerId,
        customerId: dto.customerId,
        grantedByUserId,
        status: dto.status,
        canViewLiveBids: dto.canViewLiveBids,
        canPlacePreBids: dto.canPlacePreBids,
        canPlaceLiveBids: dto.canPlaceLiveBids,
        canViewInvoices: dto.canViewInvoices,
        canViewPayments: dto.canViewPayments,
        hideAuctionCredentials: dto.hideAuctionCredentials,
        hideMaxBidFromCustomer: dto.hideMaxBidFromCustomer,
        requireLogoutCode: dto.requireLogoutCode,
        logoutCodeHash,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined,
      },
      include: {
        auctionAccount: { select: { id: true, platform: true, status: true } },
        broker: { select: { id: true, brokerCode: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    await this.activityService.record({
      dealerId: grant.dealerId,
      actorUserId: grantedByUserId,
      brokerId: grant.brokerId,
      customerId: grant.customerId,
      auctionAccountId: grant.auctionAccountId,
      type: 'access_grant_created',
      title: 'Auction account connection created',
      body: `Connected ${grant.brokerId ? 'broker' : 'customer'} access to the auction account.`,
      metadata: {
        grantId: grant.id,
        status: grant.status,
      },
    });

    return grant;
  }

  async findAll(query: AuctionAccountAccessGrantQueryDto): Promise<PaginatedResponse<AuctionAccountAccessGrantListItem>> {
    const { limit, offset } = normalizePagination(query);

    const where: Prisma.AuctionAccountAccessGrantWhereInput = {
      dealerId: query.dealerId,
      auctionAccountId: query.auctionAccountId,
      brokerId: query.brokerId,
      customerId: query.customerId,
      status: query.status,
    };

    const [data, total] = await Promise.all([
      this.prisma.auctionAccountAccessGrant.findMany({
        where,
        include: {
          auctionAccount: { select: { id: true, platform: true, status: true } },
          broker: { select: { id: true, brokerCode: true, user: { select: { name: true } } } },
          customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      this.prisma.auctionAccountAccessGrant.count({ where }),
    ]);

    return { data, total, limit, offset };
  }

  async findOne(id: string): Promise<AuctionAccountAccessGrantListItem> {
    const grant = await this.prisma.auctionAccountAccessGrant.findUnique({
      where: { id },
      include: {
        auctionAccount: { select: { id: true, platform: true, status: true } },
        broker: { select: { id: true, brokerCode: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    if (!grant) {
      throw new NotFoundException('Auction account access grant not found');
    }

    return grant;
  }

  async update(id: string, dto: UpdateAuctionAccountAccessGrantDto, actorUserId?: string): Promise<AuctionAccountAccessGrantListItem> {
    const existing = await this.prisma.auctionAccountAccessGrant.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Auction account access grant not found');
    }

    const grant = await this.prisma.auctionAccountAccessGrant.update({
      where: { id },
      data: {
        status: dto.status,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined,
      },
      include: {
        auctionAccount: { select: { id: true, platform: true, status: true } },
        broker: { select: { id: true, brokerCode: true, user: { select: { name: true } } } },
        customer: { select: { id: true, customerCode: true, user: { select: { name: true } } } },
      },
    });

    await this.activityService.record({
      dealerId: grant.dealerId,
      actorUserId,
      brokerId: grant.brokerId,
      customerId: grant.customerId,
      auctionAccountId: grant.auctionAccountId,
      type: 'access_grant_updated',
      title: 'Auction account connection updated',
      body: `Updated the ${grant.brokerId ? 'broker' : 'customer'} connection for the auction account.`,
      metadata: {
        previousStatus: existing.status,
        nextStatus: grant.status,
      },
    });

    return grant;
  }
}