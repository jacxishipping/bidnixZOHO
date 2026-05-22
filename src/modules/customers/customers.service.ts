import { randomInt } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ActivityEventType, Dealer, Purchase, Role, User, Vehicle } from '@prisma/client';

import { Role as AppRole } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CustomerQueryDto } from './dto/customer-query.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

interface CustomerProfileBase {
  id: string;
  customerCode: string | null;
  userId: string;
  dealerId: string;
  createdAt: Date;
  updatedAt: Date;
  user: Pick<User, 'id' | 'name' | 'email' | 'role'>;
  dealer: Pick<Dealer, 'id' | 'name'>;
  vehicles: Pick<Vehicle, 'id' | 'lotNumber' | 'platform' | 'status' | 'createdAt'>[];
  purchases: Pick<
    Purchase,
    'id' | 'vehicleId' | 'finalPrice' | 'fees' | 'totalCost' | 'createdAt'
  >[];
  _count?: { vehicles: number; purchases: number };
}

export interface CustomerProfile extends CustomerProfileBase {
  history: {
    totalVehicles: number;
    totalPurchases: number;
    totalSpent: number;
    recentVehicles: Pick<Vehicle, 'id' | 'lotNumber' | 'status' | 'createdAt'>[];
    recentPurchases: Pick<Purchase, 'id' | 'vehicleId' | 'totalCost' | 'createdAt'>[];
  };
}

@Injectable()
export class CustomersService {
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
        select: { id: true, dealerId: true },
      });

      if (!customer || (requestedDealerId && customer.dealerId !== requestedDealerId)) {
        return { hasAccess: false };
      }

      return {
        hasAccess: true,
        where: {
          id: customer.id,
          dealerId: customer.dealerId,
        },
      };
    }

    return { hasAccess: false };
  }

  async create(dto: CreateCustomerDto, actorUserId: string): Promise<CustomerProfile> {
    await this.ensureDealerExists(dto.dealerId);
    await this.ensureCustomerEmailAvailable(dto.email);

    const customerCode = await this.generateUniqueCustomerCode();
    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const customer = await this.prisma.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          password: hashedPassword,
          role: Role.customer,
        },
      });

      return transaction.customer.create({
        data: {
          customerCode,
          userId: user.id,
          dealerId: dto.dealerId,
        },
      });
    });

    await this.prisma.customerAccountPolicy.create({
      data: {
        customerId: customer.id,
        dealerId: customer.dealerId,
      },
    });

    await this.activityService.record({
      dealerId: dto.dealerId,
      actorUserId,
      customerId: customer.id,
      type: ActivityEventType.customer_created,
      title: `Customer "${dto.name}" created`,
      metadata: { customerCode, customerEmail: dto.email },
    });

    return this.findOne(customer.id);
  }

  async findAll(
    query: CustomerQueryDto,
    actor?: AuthUser,
  ): Promise<PaginatedResponse<CustomerProfile>> {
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
              { customerCode: { contains: search, mode: 'insensitive' as const } },
              { userId: { contains: search, mode: 'insensitive' as const } },
              { dealerId: { contains: search, mode: 'insensitive' as const } },
              { user: { name: { contains: search, mode: 'insensitive' as const } } },
              { user: { email: { contains: search, mode: 'insensitive' as const } } },
              { dealer: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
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
          vehicles: {
            select: {
              id: true,
              lotNumber: true,
              platform: true,
              status: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: 'desc',
            },
            take: 5,
          },
          purchases: {
            select: {
              id: true,
              vehicleId: true,
              finalPrice: true,
              fees: true,
              totalCost: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: 'desc',
            },
            take: 5,
          },
          _count: {
            select: {
              vehicles: true,
              purchases: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    // Batch-fetch totalSpent per customer via groupBy instead of N separate queries
    const customerIds = customers.map((c) => c.id);
    const spentByCustomer =
      customerIds.length > 0
        ? await this.prisma.purchase.groupBy({
            by: ['customerId'],
            where: { customerId: { in: customerIds } },
            _sum: { totalCost: true },
          })
        : [];
    const spentMap = new Map(
      spentByCustomer.map((row) => [row.customerId, Number(row._sum.totalCost ?? 0)]),
    );

    return {
      data: customers.map((customer) =>
        this.toCustomerProfile(customer, spentMap.get(customer.id)),
      ),
      total,
      limit,
      offset,
    };
  }

  async findOne(id: string): Promise<CustomerProfile> {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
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
        vehicles: {
          select: {
            id: true,
            lotNumber: true,
            platform: true,
            status: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
        purchases: {
          select: {
            id: true,
            vehicleId: true,
            finalPrice: true,
            fees: true,
            totalCost: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.toCustomerProfile(customer);
  }

  async update(id: string, dto: UpdateCustomerDto, actorUserId: string): Promise<CustomerProfile> {
    const current = await this.findOne(id);
    const nextDealerId = dto.dealerId ?? current.dealerId;

    if (dto.userId && dto.userId !== current.userId) {
      await this.ensureUserExists(dto.userId);
      await this.ensureUniqueCustomerProfile(dto.userId);
    }

    if (dto.dealerId && dto.dealerId !== current.dealerId) {
      await this.ensureDealerExists(dto.dealerId);
    }

    if (dto.vehicleIds?.length) {
      await this.ensureVehiclesBelongToDealer(dto.vehicleIds, nextDealerId);
    }

    if (dto.purchaseIds?.length) {
      await this.ensurePurchasesBelongToDealer(dto.purchaseIds, nextDealerId);
    }

    const customer = await this.prisma.customer.update({
      where: { id },
      data: {
        ...(dto.userId ? { userId: dto.userId } : {}),
        ...(dto.dealerId ? { dealerId: dto.dealerId } : {}),
        ...(dto.vehicleIds
          ? {
              vehicles: {
                set: dto.vehicleIds.map((vehicleId) => ({ id: vehicleId })),
              },
            }
          : {}),
        ...(dto.purchaseIds
          ? {
              purchases: {
                set: dto.purchaseIds.map((purchaseId) => ({ id: purchaseId })),
              },
            }
          : {}),
      },
    });

    const result = await this.findOne(customer.id);

    await this.activityService.record({
      dealerId: current.dealerId,
      actorUserId,
      customerId: id,
      type: ActivityEventType.customer_updated,
      title: `Customer "${current.user.name}" updated`,
      metadata: { changes: { userId: dto.userId, dealerId: dto.dealerId } },
    });

    return result;
  }

  async remove(id: string, actorUserId: string): Promise<void> {
    const customer = await this.findOne(id);

    await this.prisma.softDelete('customer', { id });

    await this.activityService.record({
      dealerId: customer.dealerId,
      actorUserId,
      customerId: id,
      type: ActivityEventType.customer_deleted,
      title: `Customer "${customer.user.name}" deleted`,
    });
  }

  private toCustomerProfile(
    customer: CustomerProfileBase,
    precomputedSpent?: number,
  ): CustomerProfile {
    const totalSpent =
      precomputedSpent ??
      customer.purchases.reduce((sum, purchase) => sum + Number(purchase.totalCost), 0);
    const totalVehicles = customer._count?.vehicles ?? customer.vehicles.length;
    const totalPurchases = customer._count?.purchases ?? customer.purchases.length;

    return {
      ...customer,
      history: {
        totalVehicles,
        totalPurchases,
        totalSpent: Number(totalSpent.toFixed(2)),
        recentVehicles: customer.vehicles.map((vehicle) => ({
          id: vehicle.id,
          lotNumber: vehicle.lotNumber,
          status: vehicle.status,
          createdAt: vehicle.createdAt,
        })),
        recentPurchases: customer.purchases.map((purchase) => ({
          id: purchase.id,
          vehicleId: purchase.vehicleId,
          totalCost: purchase.totalCost,
          createdAt: purchase.createdAt,
        })),
      },
    };
  }

  private async ensureUserExists(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new BadRequestException('Customer user does not exist');
    }
  }

  private async ensureDealerExists(dealerId: string): Promise<void> {
    const dealer = await this.prisma.dealer.findUnique({ where: { id: dealerId } });

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }
  }

  private async ensureUniqueCustomerProfile(userId: string): Promise<void> {
    const existing = await this.prisma.customer.findUnique({ where: { userId } });

    if (existing) {
      throw new BadRequestException('Customer profile already exists for this user');
    }
  }

  private async ensureCustomerEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { email } });

    if (existing) {
      throw new BadRequestException('Customer email is already registered');
    }
  }

  private async generateUniqueCustomerCode(): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const customerCode = randomInt(10000000, 100000000).toString();
      const existing = await this.prisma.customer.findUnique({ where: { customerCode } });

      if (!existing) {
        return customerCode;
      }
    }

    throw new BadRequestException('Unable to allocate customer code. Please retry.');
  }

  private async ensureVehiclesBelongToDealer(
    vehicleIds: string[],
    dealerId: string,
  ): Promise<void> {
    const count = await this.prisma.vehicle.count({
      where: {
        id: { in: vehicleIds },
        dealerId,
      },
    });

    if (count !== vehicleIds.length) {
      throw new BadRequestException('One or more vehicles do not belong to the given dealer');
    }
  }

  private async ensurePurchasesBelongToDealer(
    purchaseIds: string[],
    dealerId: string,
  ): Promise<void> {
    const count = await this.prisma.purchase.count({
      where: {
        id: { in: purchaseIds },
        dealerId,
      },
    });

    if (count !== purchaseIds.length) {
      throw new BadRequestException('One or more purchases do not belong to the given dealer');
    }
  }
}
