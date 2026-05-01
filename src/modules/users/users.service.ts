import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, User } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { PaginatedResponse, normalizePagination } from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';

import { CreateUserDto } from './dto/create-user.dto';
import { UserQueryDto } from './dto/user-query.dto';

export interface UserListItem {
  id: string;
  name: string;
  email: string;
  role: User['role'];
  emailVerifiedAt: Date | null;
  createdAt: Date;
  activeSessionCount: number;
  lastSessionAt: Date | null;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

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
          createdAt: true,
        },
        orderBy: [
          { name: 'asc' },
          { createdAt: 'desc' },
        ],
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

    const sessionSummary = sessions.reduce<Map<string, { activeSessionCount: number; lastSessionAt: Date | null }>>((summary, session) => {
      const current = summary.get(session.userId) ?? { activeSessionCount: 0, lastSessionAt: null };
      current.activeSessionCount += 1;
      current.lastSessionAt = !current.lastSessionAt || current.lastSessionAt < session.lastUsedAt ? session.lastUsedAt : current.lastSessionAt;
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
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }

      throw error;
    }
  }

  createUser(data: CreateUserDto & { password: string; emailVerifiedAt?: Date | null }): Promise<User> {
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
