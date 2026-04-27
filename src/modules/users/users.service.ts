import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';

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
  createdAt: Date;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: UserQueryDto = {}): Promise<PaginatedResponse<UserListItem>> {
    const { limit, offset } = normalizePagination(query);
    const where = {
      ...(query.role ? { role: query.role } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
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
    ]);

    return {
      data,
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
