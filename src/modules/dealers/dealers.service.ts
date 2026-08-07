import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ActivityEventType, Prisma, Role } from '@prisma/client';

import { Role as AppRole } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { AuthService } from '../../auth/auth.service';

import { CreateDealerDto } from './dto/create-dealer.dto';
import { DealerQueryDto } from './dto/dealer-query.dto';
import { UpdateDealerDto } from './dto/update-dealer.dto';
import { UpdateDealerTeamMemberDto } from './dto/update-dealer-team-member.dto';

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
  auctionAccounts: Array<{
    id: string;
    platform: 'copart' | 'iaai';
    status: string;
    email: string;
    createdAt: Date;
  }>;
}

export interface DealerTeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  profileId: string | null;
  profileCode: string | null;
  createdAt: Date;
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
  auctionAccounts: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      platform: true,
      status: true,
      normalizedEmail: true,
      createdAt: true,
    },
  },
} as const;

@Injectable()
export class DealersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
    @Optional() private readonly authService?: AuthService,
  ) {}

  private async resolveActorScope(actor: AuthUser, requestedOwnerId?: string) {
    if (actor.role === AppRole.ADMIN) {
      return null;
    }

    if (actor.role === AppRole.DEALER) {
      if (requestedOwnerId && requestedOwnerId !== actor.id) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          ownerId: actor.id,
        } satisfies Prisma.DealerWhereInput,
      };
    }

    if (actor.role === AppRole.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      if (!broker) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          id: broker.dealerId,
          ownerId: requestedOwnerId,
        } satisfies Prisma.DealerWhereInput,
      };
    }

    if (actor.role === AppRole.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: { dealerId: true },
      });

      if (!customer) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          id: customer.dealerId,
          ownerId: requestedOwnerId,
        } satisfies Prisma.DealerWhereInput,
      };
    }

    return { hasAccess: false };
  }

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

    return this.toDealerRecord(dealer);
  }

  async findAll(query: DealerQueryDto, actor?: AuthUser): Promise<PaginatedResponse<DealerRecord>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const scope = actor ? await this.resolveActorScope(actor, query.ownerId) : null;

    if (scope && !scope.hasAccess) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    const where: Prisma.DealerWhereInput = {
      ...(scope?.where ?? { ownerId: query.ownerId }),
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
      data: data.map((dealer) => this.toDealerRecord(dealer)),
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

    return this.toDealerRecord(dealer);
  }

  private toDealerRecord(
    dealer: Prisma.DealerGetPayload<{ include: typeof dealerInclude }>,
  ): DealerRecord {
    return {
      id: dealer.id,
      name: dealer.name,
      ownerId: dealer.ownerId,
      createdAt: dealer.createdAt,
      updatedAt: dealer.updatedAt,
      owner: dealer.owner,
      auctionAccounts: (dealer.auctionAccounts ?? []).map((account) => ({
        id: account.id,
        platform: account.platform,
        status: account.status,
        email: account.normalizedEmail ?? 'Hidden account',
        createdAt: account.createdAt,
      })),
    };
  }

  async findTeamMembers(dealerId: string, actor: AuthUser): Promise<DealerTeamMember[]> {
    if (actor.role !== AppRole.ADMIN && actor.role !== AppRole.DEALER) {
      throw new ForbiddenException('Only dealer owners and admins can view dealer team members');
    }

    return this.loadTeamMembers(dealerId);
  }

  private async loadTeamMembers(dealerId: string): Promise<DealerTeamMember[]> {
    const dealer = await this.prisma.dealer.findUnique({
      where: { id: dealerId },
      select: {
        owner: {
          select: { id: true, name: true, email: true, role: true, createdAt: true },
        },
        brokers: {
          where: { deletedAt: null },
          select: {
            id: true,
            brokerCode: true,
            user: { select: { id: true, name: true, email: true, role: true, createdAt: true } },
          },
        },
        customers: {
          where: { deletedAt: null },
          select: {
            id: true,
            customerCode: true,
            user: { select: { id: true, name: true, email: true, role: true, createdAt: true } },
          },
        },
      },
    });

    if (!dealer) {
      throw new NotFoundException('Dealer not found');
    }

    return [
      { ...dealer.owner, profileId: null, profileCode: null },
      ...dealer.brokers.map((broker) => ({
        ...broker.user,
        profileId: broker.id,
        profileCode: broker.brokerCode,
      })),
      ...dealer.customers.map((customer) => ({
        ...customer.user,
        profileId: customer.id,
        profileCode: customer.customerCode,
      })),
    ].sort((left, right) => left.name.localeCompare(right.name));
  }

  async updateTeamMember(
    dealerId: string,
    userId: string,
    dto: UpdateDealerTeamMemberDto,
    actor: AuthUser,
  ): Promise<DealerTeamMember> {
    const members = await this.loadTeamMembers(dealerId);
    const member = members.find((candidate) => candidate.id === userId);

    if (!member) {
      throw new NotFoundException('User is not assigned to this dealer');
    }

    const email = dto.email?.trim().toLowerCase();
    if (email && email !== member.email) {
      const duplicate = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (duplicate) {
        throw new BadRequestException('Email is already registered');
      }
    }

    const emailChanged = Boolean(email && email !== member.email);

    const name = dto.name?.trim();
    if (name !== undefined && !name) {
      throw new BadRequestException('Name cannot be blank');
    }

    const password = dto.password ? await bcrypt.hash(dto.password, 10) : undefined;
    const user = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.user.update({
        where: { id: userId },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(email ? { email, emailVerifiedAt: null } : {}),
          ...(password ? { password } : {}),
        },
        select: { id: true, name: true, email: true, role: true, createdAt: true },
      });

      if (password) {
        await transaction.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return updated;
    });

    const result = {
      ...user,
      profileId: member.profileId,
      profileCode: member.profileCode,
    };

    if (emailChanged && this.authService) {
      await this.authService.issueEmailVerificationForUser(userId, true);
    }

    await this.activityService.record({
      dealerId,
      actorUserId: actor.id,
      brokerId: member.role === Role.broker ? member.profileId : undefined,
      customerId: member.role === Role.customer ? member.profileId : undefined,
      type:
        member.role === Role.broker
          ? ActivityEventType.broker_updated
          : ActivityEventType.customer_updated,
      title: 'Dealer team member updated',
      body: password
        ? `Updated ${member.role} profile and reset the account password.`
        : `Updated ${member.role} profile.`,
      metadata: {
        targetUserId: userId,
        changedFields: [
          ...(name !== undefined ? ['name'] : []),
          ...(emailChanged ? ['email'] : []),
          ...(password ? ['password'] : []),
        ],
        sessionsRevoked: Boolean(password),
        emailVerificationIssued: emailChanged,
      },
    });

    return result;
  }

  async update(id: string, dto: UpdateDealerDto, actor: AuthUser): Promise<DealerRecord> {
    await this.findOne(id);
    const name = dto.name?.trim();
    if (name !== undefined && !name) {
      throw new BadRequestException('Dealer name cannot be blank');
    }

    if (dto.ownerId) {
      if (actor.role !== AppRole.ADMIN) {
        throw new ForbiddenException('Only admins can transfer dealership ownership');
      }

      await this.ensureValidOwner(dto.ownerId);
    }

    const dealer = await this.prisma.dealer.update({
      where: { id },
      data: { ...dto, ...(name !== undefined ? { name } : {}) },
      include: dealerInclude,
    });

    await this.activityService.record({
      dealerId: id,
      actorUserId: actor.id,
      type: ActivityEventType.dealer_updated,
      title: `Dealer "${dealer.name}" updated`,
      metadata: { changes: dto } as any,
    });

    return this.toDealerRecord(dealer);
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
