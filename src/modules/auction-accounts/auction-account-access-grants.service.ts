import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccessGrantStatus, Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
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

export type AuctionAccountAssignmentMatrix = Array<{
  dealer: { id: string; name: string };
  accounts: Array<{ id: string; platform: string; status: string }>;
  members: Array<{
    id: string;
    name: string;
    role: 'broker' | 'customer';
    grants: Array<{
      accountId: string;
      canPlacePreBids: boolean;
      canPlaceLiveBids: boolean;
      canViewInvoices: boolean;
      canViewPayments: boolean;
    }>;
  }>;
}>;

@Injectable()
export class AuctionAccountAccessGrantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async create(
    dto: CreateAuctionAccountAccessGrantDto,
    grantedByUserId?: string,
  ): Promise<AuctionAccountAccessGrantListItem> {
    const assigneeCount = Number(Boolean(dto.brokerId)) + Number(Boolean(dto.customerId));
    if (assigneeCount !== 1) {
      throw new BadRequestException('Exactly one of brokerId or customerId is required');
    }

    const [account, broker, customer] = await Promise.all([
      this.prisma.auctionAccount.findUnique({
        where: { id: dto.auctionAccountId, deletedAt: null },
      }),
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
      throw new BadRequestException(
        'Customer must belong to the same dealer as the auction account',
      );
    }

    // Prevent duplicate active grants for the same account + assignee pair
    const existingActive = await this.prisma.auctionAccountAccessGrant.findFirst({
      where: {
        auctionAccountId: dto.auctionAccountId,
        status: 'active',
        ...(dto.brokerId ? { brokerId: dto.brokerId } : { customerId: dto.customerId }),
      },
      select: { id: true },
    });

    if (existingActive) {
      throw new BadRequestException(
        'An active grant for this auction account and assignee already exists',
      );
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

  async findAll(
    query: AuctionAccountAccessGrantQueryDto,
    actor: AuthUser,
  ): Promise<PaginatedResponse<AuctionAccountAccessGrantListItem>> {
    const { limit, offset } = normalizePagination(query);
    const scope = this.buildActorScope(actor);

    const where: Prisma.AuctionAccountAccessGrantWhereInput = {
      dealerId: query.dealerId,
      auctionAccountId: query.auctionAccountId,
      brokerId: query.brokerId,
      customerId: query.customerId,
      status: query.status,
      ...scope,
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

  async findOne(id: string, actor: AuthUser): Promise<AuctionAccountAccessGrantListItem> {
    const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
      where: { id, ...this.buildActorScope(actor) },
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

  private buildActorScope(actor: AuthUser): Prisma.AuctionAccountAccessGrantWhereInput {
    if (actor.role === Role.ADMIN) {
      return {};
    }

    if (actor.role === Role.DEALER) {
      return { dealer: { ownerId: actor.id } };
    }

    if (actor.role === Role.BROKER) {
      return { broker: { userId: actor.id } };
    }

    return { customer: { userId: actor.id } };
  }

  async assignmentMatrix(actor: AuthUser): Promise<AuctionAccountAssignmentMatrix> {
    if (actor.role !== Role.ADMIN && actor.role !== Role.DEALER) {
      throw new ForbiddenException('Only dealer owners and admins can view the assignment matrix');
    }

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        status: AccessGrantStatus.active,
        ...this.buildActorScope(actor),
      },
      select: {
        dealer: { select: { id: true, name: true } },
        auctionAccount: { select: { id: true, platform: true, status: true } },
        broker: { select: { user: { select: { id: true, name: true } } } },
        customer: { select: { user: { select: { id: true, name: true } } } },
        canPlacePreBids: true,
        canPlaceLiveBids: true,
        canViewInvoices: true,
        canViewPayments: true,
      },
      orderBy: [{ dealerId: 'asc' }, { createdAt: 'asc' }],
    });

    const dealers = new Map<string, AuctionAccountAssignmentMatrix[number]>();
    for (const grant of grants) {
      const dealer = dealers.get(grant.dealer.id) ?? {
        dealer: grant.dealer,
        accounts: [],
        members: [],
      };
      if (!dealers.has(grant.dealer.id)) dealers.set(grant.dealer.id, dealer);

      if (!dealer.accounts.some((account) => account.id === grant.auctionAccount.id)) {
        dealer.accounts.push(grant.auctionAccount);
      }

      const assignee = grant.broker?.user ?? grant.customer?.user;
      if (!assignee) continue;
      const role = grant.broker ? 'broker' : 'customer';
      const member = dealer.members.find((candidate) => candidate.id === assignee.id) ?? {
        id: assignee.id,
        name: assignee.name,
        role,
        grants: [],
      };
      if (!dealer.members.some((candidate) => candidate.id === assignee.id)) {
        dealer.members.push(member);
      }
      member.grants.push({
        accountId: grant.auctionAccount.id,
        canPlacePreBids: grant.canPlacePreBids,
        canPlaceLiveBids: grant.canPlaceLiveBids,
        canViewInvoices: grant.canViewInvoices,
        canViewPayments: grant.canViewPayments,
      });
    }

    return [...dealers.values()];
  }

  async update(
    id: string,
    dto: UpdateAuctionAccountAccessGrantDto,
    actorUserId?: string,
  ): Promise<AuctionAccountAccessGrantListItem> {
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

  async revoke(id: string, actorUserId?: string): Promise<AuctionAccountAccessGrantListItem> {
    const existing = await this.prisma.auctionAccountAccessGrant.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Auction account access grant not found');
    }

    if (existing.status === 'revoked') {
      throw new BadRequestException('Grant is already revoked');
    }

    const grant = await this.prisma.auctionAccountAccessGrant.update({
      where: { id },
      data: { status: 'revoked' },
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
      title: 'Auction account connection revoked',
      body: `Revoked ${grant.brokerId ? 'broker' : 'customer'} access to the auction account.`,
      metadata: { grantId: grant.id, previousStatus: existing.status, nextStatus: 'revoked' },
    });

    return grant;
  }

  async suspend(id: string, actorUserId?: string): Promise<AuctionAccountAccessGrantListItem> {
    const existing = await this.prisma.auctionAccountAccessGrant.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Auction account access grant not found');
    }

    if (existing.status === 'suspended') {
      throw new BadRequestException('Grant is already suspended');
    }

    if (existing.status === 'revoked') {
      throw new BadRequestException('Revoked grants cannot be suspended');
    }

    const grant = await this.prisma.auctionAccountAccessGrant.update({
      where: { id },
      data: { status: 'suspended' },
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
      title: 'Auction account connection suspended',
      body: `Suspended ${grant.brokerId ? 'broker' : 'customer'} access to the auction account.`,
      metadata: { grantId: grant.id, previousStatus: existing.status, nextStatus: 'suspended' },
    });

    return grant;
  }

  async reinstate(id: string, actorUserId?: string): Promise<AuctionAccountAccessGrantListItem> {
    const existing = await this.prisma.auctionAccountAccessGrant.findUnique({ where: { id } });

    if (!existing) {
      throw new NotFoundException('Auction account access grant not found');
    }

    if (existing.status !== 'suspended') {
      throw new BadRequestException('Only suspended grants can be reinstated');
    }

    const grant = await this.prisma.auctionAccountAccessGrant.update({
      where: { id },
      data: { status: 'active' },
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
      title: 'Auction account connection reinstated',
      body: `Reinstated ${grant.brokerId ? 'broker' : 'customer'} access to the auction account.`,
      metadata: { grantId: grant.id, previousStatus: existing.status, nextStatus: 'active' },
    });

    return grant;
  }
}
