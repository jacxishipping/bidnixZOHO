import {
  BadRequestException,
  Injectable,
  MethodNotAllowedException,
  NotFoundException,
} from '@nestjs/common';
import { AccessGrantStatus, Prisma, Purchase } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import {
  PaginatedResponse,
  normalizePagination,
} from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { PurchaseQueryDto } from './dto/purchase-query.dto';

interface PurchaseSummary {
  totalRevenue: number;
  totalPurchases: number;
}

export interface PurchaseListItem extends Purchase {
  auctionAccount: {
    id: string;
    platform: string;
  } | null;
  vehicle: {
    id: string;
    lotNumber: string;
    year: number | null;
    make: string | null;
    model: string | null;
    imageUrl: string | null;
  };
  customer: {
    id: string;
    customerCode: string | null;
    user: {
      name: string;
    };
  };
}

export interface PurchaseListResponse extends PaginatedResponse<PurchaseListItem> {
  summary?: PurchaseSummary;
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityService: ActivityService,
  ) {}

  async create(dto: CreatePurchaseDto, actor?: AuthUser): Promise<Purchase> {
    const [vehicle, customer, dealer, existingPurchase] = await Promise.all([
      this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } }),
      this.prisma.customer.findUnique({ where: { id: dto.customerId } }),
      this.prisma.dealer.findUnique({ where: { id: dto.dealerId } }),
      this.prisma.purchase.findUnique({ where: { vehicleId: dto.vehicleId } }),
    ]);

    if (!vehicle) {
      throw new BadRequestException('Vehicle does not exist');
    }

    if (!customer) {
      throw new BadRequestException('Customer does not exist');
    }

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }

    if (existingPurchase) {
      throw new BadRequestException('Purchase for this vehicle already exists');
    }

    if (vehicle.dealerId !== dto.dealerId || customer.dealerId !== dto.dealerId) {
      throw new BadRequestException(
        'Vehicle and customer must belong to the same dealer as purchase',
      );
    }

    const resolvedAuctionAccountId = dto.auctionAccountId ?? vehicle.auctionAccountId ?? null;

    if (!resolvedAuctionAccountId) {
      throw new BadRequestException('Auction account provenance is required for new purchases');
    }

    const auctionAccount = await this.prisma.auctionAccount.findUnique({
      where: { id: resolvedAuctionAccountId },
    });
    if (!auctionAccount || auctionAccount.dealerId !== dto.dealerId) {
      throw new BadRequestException('Auction account must belong to the same dealer as purchase');
    }

    const finalPriceDecimal = new Prisma.Decimal(dto.finalPrice);
    const feesDecimal = new Prisma.Decimal(dto.fees);
    const totalCostDecimal = finalPriceDecimal.add(feesDecimal);
    const totalCost = Number(totalCostDecimal.toFixed(2));

    const { purchase, invoice } = await this.prisma.$transaction(async (tx) => {
      const createdPurchase = await tx.purchase.create({
        data: {
          vehicleId: dto.vehicleId,
          auctionAccountId: resolvedAuctionAccountId,
          customerId: dto.customerId,
          dealerId: dto.dealerId,
          finalPrice: finalPriceDecimal,
          fees: feesDecimal,
          totalCost: totalCostDecimal,
        },
      });

      const createdInvoice = await tx.invoice.create({
        data: {
          dealerId: createdPurchase.dealerId,
          auctionAccountId: resolvedAuctionAccountId,
          vehicleId: createdPurchase.vehicleId,
          purchaseId: createdPurchase.id,
          brokerId: vehicle.brokerId,
          customerId: createdPurchase.customerId,
          subtotal: createdPurchase.finalPrice,
          fees: createdPurchase.fees,
          total: createdPurchase.totalCost,
          status: 'draft',
        },
      });

      return { purchase: createdPurchase, invoice: createdInvoice };
    });

    await this.activityService.record({
      dealerId: purchase.dealerId,
      actorUserId: actor?.id,
      customerId: purchase.customerId,
      vehicleId: purchase.vehicleId,
      auctionAccountId: resolvedAuctionAccountId,
      type: 'purchase_recorded',
      title: 'Purchase and Draft Invoice recorded',
      body: `Purchase ledger entry and draft invoice created with total cost $${totalCost.toLocaleString('en-US')}.`,
      metadata: {
        purchaseId: purchase.id,
        invoiceId: invoice.id,
        totalCost,
      },
    });

    return purchase;
  }

  async findAll(query: PurchaseQueryDto, actor?: AuthUser): Promise<PurchaseListResponse> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const visibility = actor ? await this.resolveVisibility(actor) : null;

    if (
      visibility?.ownedDealerIds &&
      query.dealerId &&
      !visibility.ownedDealerIds.includes(query.dealerId)
    ) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
        ...(query.includeSummary ? { summary: { totalRevenue: 0, totalPurchases: 0 } } : {}),
      };
    }

    if (visibility && !visibility.ownedDealerIds && visibility.accountIds?.length === 0) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
        ...(query.includeSummary ? { summary: { totalRevenue: 0, totalPurchases: 0 } } : {}),
      };
    }

    const roleScopedDealerFilter = visibility?.ownedDealerIds
      ? (query.dealerId ?? { in: visibility.ownedDealerIds })
      : query.dealerId;

    const where: Prisma.PurchaseWhereInput = {
      dealerId: roleScopedDealerFilter,
      customerId: query.customerId,
      ...(visibility?.accountIds ? { auctionAccountId: { in: visibility.accountIds } } : {}),
      ...(search
        ? {
            OR: [
              { vehicle: { lotNumber: { contains: search, mode: 'insensitive' } } },
              {
                customer: {
                  is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } },
                },
              },
              { dealer: { is: { name: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        include: {
          auctionAccount: {
            select: {
              id: true,
              platform: true,
            },
          },
          vehicle: {
            select: {
              id: true,
              lotNumber: true,
              year: true,
              make: true,
              model: true,
              imageUrl: true,
            },
          },
          customer: {
            select: {
              id: true,
              customerCode: true,
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.purchase.count({ where }),
    ]);

    if (!query.includeSummary) {
      return { data, total, limit, offset };
    }

    const aggregate = await this.prisma.purchase.aggregate({
      where,
      _sum: {
        totalCost: true,
      },
      _count: {
        _all: true,
      },
    });

    return {
      data,
      total,
      limit,
      offset,
      summary: {
        totalRevenue: Number(aggregate._sum.totalCost ?? 0),
        totalPurchases: aggregate._count._all,
      },
    };
  }

  async findAllForUser(userId: string, query: PurchaseQueryDto): Promise<PurchaseListResponse> {
    const customer = await this.prisma.customer.findFirst({
      where: { userId },
      select: { id: true },
    });
    if (!customer) {
      return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
    }
    return this.findAll(
      { ...query, customerId: customer.id },
      { id: userId, email: '', role: Role.CUSTOMER },
    );
  }

  async findOne(id: string, actor?: AuthUser): Promise<Purchase> {
    const purchase = await this.prisma.purchase.findUnique({ where: { id } });

    if (!purchase) {
      throw new NotFoundException('Purchase not found');
    }

    const visibility = actor ? await this.resolveVisibility(actor) : null;
    if (visibility?.ownedDealerIds && !visibility.ownedDealerIds.includes(purchase.dealerId)) {
      throw new NotFoundException('Purchase not found');
    }

    if (
      visibility?.accountIds &&
      (!purchase.auctionAccountId || !visibility.accountIds.includes(purchase.auctionAccountId))
    ) {
      throw new NotFoundException('Purchase not found');
    }

    return purchase;
  }

  private async resolveVisibility(
    actor: AuthUser,
  ): Promise<{ accountIds?: string[]; ownedDealerIds?: string[] } | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      return { ownedDealerIds: dealers.map((dealer) => dealer.id) };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });
      if (!broker) {
        return { accountIds: [] };
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: broker.dealerId,
          status: AccessGrantStatus.active,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
          ],
          OR: [{ brokerId: broker.id }, { brokerId: null, customerId: null }],
        },
        select: { auctionAccountId: true },
      });

      return { accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))) };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { userId: actor.id },
      select: { id: true, dealerId: true },
    });
    if (!customer) {
      return { accountIds: [] };
    }

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        dealerId: customer.dealerId,
        status: AccessGrantStatus.active,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
        ],
        OR: [{ customerId: customer.id }, { brokerId: null, customerId: null }],
      },
      select: { auctionAccountId: true },
    });

    return { accountIds: Array.from(new Set(grants.map((grant) => grant.auctionAccountId))) };
  }

  update(id: string): never {
    throw new MethodNotAllowedException(
      `Purchases are immutable ledger entries. Update is not allowed for purchase ${id}.`,
    );
  }

  remove(id: string): never {
    throw new MethodNotAllowedException(
      `Purchases are immutable ledger entries. Delete is not allowed for purchase ${id}.`,
    );
  }
}
