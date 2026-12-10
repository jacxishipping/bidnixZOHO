import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActivityEventType, Prisma, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { AuthService } from '../../auth/auth.service';
import { ActivityService } from '../activity/activity.service';

import { CreateUserDto } from './dto/create-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';

export interface UserListItem {
  id: string;
  name: string;
  email: string;
  role: User['role'];
  emailVerifiedAt: Date | null;
  status: UserStatus;
  forcePasswordChangeAt: Date | null;
  createdAt: Date;
  activeSessionCount: number;
  lastSessionAt: Date | null;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => AuthService)) private readonly authService: AuthService,
    private readonly activityService: ActivityService,
  ) {}

  async findAll(query: UserQueryDto = {}): Promise<PaginatedResponse<UserListItem>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const where = {
      ...(query.role ? { role: query.role } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [data, total, sessions] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          emailVerifiedAt: true,
          status: true,
          forcePasswordChangeAt: true,
          createdAt: true,
        },
        orderBy: [{ name: 'asc' }, { createdAt: 'desc' }],
        skip: offset,
        take: limit,
      }),
      this.prisma.user.count({ where }),
      this.prisma.refreshToken.findMany({
        where: {
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: {
          userId: true,
          lastUsedAt: true,
        },
      }),
    ]);

    const sessionSummary = sessions.reduce<
      Map<string, { activeSessionCount: number; lastSessionAt: Date | null }>
    >((summary, session) => {
      const current = summary.get(session.userId) ?? { activeSessionCount: 0, lastSessionAt: null };
      current.activeSessionCount += 1;
      current.lastSessionAt =
        !current.lastSessionAt || current.lastSessionAt < session.lastUsedAt
          ? session.lastUsedAt
          : current.lastSessionAt;
      summary.set(session.userId, current);
      return summary;
    }, new Map());

    return {
      data: data.map((user) => ({
        ...user,
        activeSessionCount: sessionSummary.get(user.id)?.activeSessionCount ?? 0,
        lastSessionAt: sessionSummary.get(user.id)?.lastSessionAt ?? null,
      })),
      total,
      limit,
      offset,
    };
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(dto: CreateUserDto, actor: AuthUser): Promise<UserListItem> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('Name cannot be blank');
    }

    const duplicate = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (duplicate) {
      throw new BadRequestException('Email is already registered');
    }

    const password = await bcrypt.hash(dto.password, 10);
    let user: Omit<UserListItem, 'activeSessionCount' | 'lastSessionAt'>;
    try {
      user = await this.prisma.user.create({
        data: {
          name,
          email,
          password,
          role: dto.role ?? Role.CUSTOMER,
          emailVerifiedAt: new Date(),
        },
        select: this.userListSelect(),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('Email is already registered');
      }

      throw error;
    }

    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.user_updated,
      title: 'User account created',
      metadata: { targetUserId: user.id, role: user.role, created: true },
    });

    return this.withSessionInfo(user);
  }

  async remove(id: string, actor: AuthUser): Promise<{ message: string }> {
    const target = await this.ensureLifecycleTarget(id, actor, true);
    try {
      await this.prisma.user.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new BadRequestException(
          'This user is linked to other records and cannot be deleted. Archive the account instead.',
        );
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('User not found');
      }

      throw error;
    }

    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.user_updated,
      title: 'User account deleted',
      metadata: { targetUserId: target.id, targetEmail: target.email, deleted: true },
    });

    return { message: 'User deleted' };
  }

  async verifyUser(id: string): Promise<UserListItem> {
    try {
      const [user, sessions] = await Promise.all([
        this.prisma.user.update({
          where: { id },
          data: { emailVerifiedAt: new Date() },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            emailVerifiedAt: true,
            status: true,
            forcePasswordChangeAt: true,
            createdAt: true,
          },
        }),
        this.prisma.refreshToken.findMany({
          where: {
            userId: id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: {
            lastUsedAt: true,
          },
        }),
      ]);

      const lastSessionAt = sessions.reduce<Date | null>((latest, session) => {
        if (!latest || latest < session.lastUsedAt) {
          return session.lastUsedAt;
        }

        return latest;
      }, null);

      return {
        ...user,
        activeSessionCount: sessions.length,
        lastSessionAt,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('User not found');
      }

      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser): Promise<UserListItem> {
    if (id === actor.id && (dto.role !== undefined || dto.password !== undefined)) {
      throw new ForbiddenException(
        'Use your profile security settings to change your own password or role',
      );
    }

    const existing = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        role: true,
        ownedDealers: { select: { id: true }, take: 1 },
        brokerProfile: { select: { id: true } },
        customerProfile: { select: { id: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (existing.role === Role.ADMIN && dto.role && dto.role !== Role.ADMIN) {
      const adminCount = await this.prisma.user.count({ where: { role: Role.ADMIN } });
      if (adminCount <= 1) {
        throw new BadRequestException('At least one administrator account must remain active');
      }
    }

    const profileRole = existing.ownedDealers.length
      ? Role.DEALER
      : existing.brokerProfile
        ? Role.BROKER
        : existing.customerProfile
          ? Role.CUSTOMER
          : null;

    if (dto.role && profileRole && dto.role !== profileRole) {
      throw new BadRequestException(
        `This user has a linked ${profileRole} profile and cannot be changed to ${dto.role}. Reassign or remove that profile first.`,
      );
    }

    const email = dto.email?.trim().toLowerCase();
    if (email && email !== existing.email) {
      const duplicate = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (duplicate) {
        throw new BadRequestException('Email is already registered');
      }
    }

    const emailChanged = Boolean(email && email !== existing.email);

    const name = dto.name?.trim();
    if (name !== undefined && !name) {
      throw new BadRequestException('Name cannot be blank');
    }

    const password = dto.password ? await bcrypt.hash(dto.password, 10) : undefined;
    const user = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.user.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(email ? { email, emailVerifiedAt: null } : {}),
          ...(dto.role ? { role: dto.role } : {}),
          ...(password ? { password } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          emailVerifiedAt: true,
          status: true,
          forcePasswordChangeAt: true,
          createdAt: true,
        },
      });

      if (password) {
        await transaction.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return updated;
    });

    const result = {
      ...user,
      activeSessionCount: 0,
      lastSessionAt: null,
    };

    if (emailChanged) {
      await this.authService.issueEmailVerificationForUser(id, true);
    }

    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.user_updated,
      title: 'User account updated',
      body: password
        ? 'Updated user profile and reset the user password.'
        : 'Updated user profile.',
      metadata: {
        targetUserId: id,
        changedFields: [
          ...(name !== undefined ? ['name'] : []),
          ...(emailChanged ? ['email'] : []),
          ...(dto.role !== undefined ? ['role'] : []),
          ...(password ? ['password'] : []),
        ],
        sessionsRevoked: Boolean(password),
        emailVerificationIssued: emailChanged,
      },
    });

    return result;
  }

  async suspend(id: string, actor: AuthUser): Promise<UserListItem> {
    return this.updateLifecycle(id, UserStatus.suspended, actor, ActivityEventType.user_suspended);
  }

  async reactivate(id: string, actor: AuthUser): Promise<UserListItem> {
    return this.updateLifecycle(id, UserStatus.active, actor, ActivityEventType.user_reactivated);
  }

  async archive(id: string, actor: AuthUser): Promise<UserListItem> {
    return this.updateLifecycle(id, UserStatus.archived, actor, ActivityEventType.user_archived);
  }

  async revokeSessions(id: string, actor: AuthUser): Promise<{ revokedCount: number }> {
    await this.ensureLifecycleTarget(id, actor, false);
    const revokedCount = await this.authService.revokeAllSessions(id);
    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.session_revoked,
      title: 'Administrator revoked user sessions',
      metadata: { targetUserId: id, revokedCount },
    });
    return { revokedCount };
  }

  async forcePasswordChange(id: string, actor: AuthUser): Promise<UserListItem> {
    const target = await this.ensureLifecycleTarget(id, actor, false);
    if (target.role === Role.BROKER) {
      throw new BadRequestException(
        'Broker accounts use access codes and cannot be forced to change a password',
      );
    }
    const user = await this.prisma.user.update({
      where: { id },
      data: { forcePasswordChangeAt: new Date() },
      select: this.userListSelect(),
    });
    await this.authService.revokeAllSessions(id);
    await this.authService.requestPasswordReset(target.email);
    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.password_reset_by_admin,
      title: 'User must change password',
      metadata: { targetUserId: id },
    });
    return this.withSessionInfo(user);
  }

  private async updateLifecycle(
    id: string,
    status: UserStatus,
    actor: AuthUser,
    eventType: ActivityEventType,
  ): Promise<UserListItem> {
    const target = await this.ensureLifecycleTarget(id, actor, status !== UserStatus.active);
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { status },
        select: this.userListSelect(),
      }),
      ...(status === UserStatus.active
        ? []
        : [
            this.prisma.refreshToken.updateMany({
              where: { userId: id, revokedAt: null },
              data: { revokedAt: new Date() },
            }),
          ]),
    ]);
    if (status !== UserStatus.active) await this.authService.revokeAllSessions(id);
    await this.activityService.record({
      actorUserId: actor.id,
      type: eventType,
      title: `User ${status}`,
      metadata: { targetUserId: target.id, previousStatus: target.status, status },
    });
    return this.withSessionInfo(user);
  }

  private async ensureLifecycleTarget(id: string, actor: AuthUser, removesActiveAdmin: boolean) {
    if (id === actor.id) {
      throw new ForbiddenException('You cannot change lifecycle settings for your own account');
    }
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!target) throw new NotFoundException('User not found');
    if (removesActiveAdmin && target.role === Role.ADMIN && target.status === UserStatus.active) {
      const activeAdminCount = await this.prisma.user.count({
        where: { role: Role.ADMIN, status: UserStatus.active },
      });
      if (activeAdminCount <= 1) {
        throw new BadRequestException('At least one active administrator account must remain');
      }
    }
    return target;
  }

  private userListSelect() {
    return {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerifiedAt: true,
      status: true,
      forcePasswordChangeAt: true,
      createdAt: true,
    } as const;
  }

  private withSessionInfo(
    user: Omit<UserListItem, 'activeSessionCount' | 'lastSessionAt'>,
  ): UserListItem {
    return { ...user, activeSessionCount: 0, lastSessionAt: null };
  }

  createUser(
    data: CreateUserDto & { password: string; emailVerifiedAt?: Date | null },
  ): Promise<User> {
    return this.prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: data.password,
        role: data.role ?? Role.CUSTOMER,
        emailVerifiedAt: data.emailVerifiedAt ?? new Date(),
      },
    });
  }
}
