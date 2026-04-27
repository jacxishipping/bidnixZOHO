import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AccessGrantStatus, Prisma, Vehicle } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PaginatedResponse, normalizePagination } from '../../common/pagination/pagination-query.dto';
import { PrismaService } from '../../database/prisma.service';

import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleQueryDto } from './dto/vehicle-query.dto';

type VehicleVisibility = {
  hasGrantAccess: boolean;
  accessibleAuctionAccountIds?: string[];
  ownedDealerIds?: string[];
  brokerId?: string;
  hideAuctionName?: boolean;
  hideSellerName?: boolean;
  hideMaxBid?: boolean;
  hideUnscheduled?: boolean;
};

@Injectable()
export class VehiclesService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly activeGrantWhere = () => {
    const now = new Date();

    return {
      status: AccessGrantStatus.active,
      AND: [
        {
          OR: [
            { startsAt: null },
            { startsAt: { lte: now } },
          ],
        },
        {
          OR: [
            { endsAt: null },
            { endsAt: { gt: now } },
          ],
        },
      ],
    } satisfies Prisma.AuctionAccountAccessGrantWhereInput;
  };

  private readonly mobileVehicleInclude = {
    dealer: {
      select: {
        id: true,
        name: true,
      },
    },
    auctionAccount: {
      select: {
        id: true,
        platform: true,
      },
    },
    broker: {
      select: {
        id: true,
        brokerCode: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    },
    customer: {
      select: {
        id: true,
        customerCode: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    },
  } satisfies Prisma.VehicleInclude;

  private async resolveActorVisibility(actor: AuthUser, requestedDealerId?: string | null, requestedBrokerId?: string | null): Promise<VehicleVisibility | null> {
    if (actor.role === Role.ADMIN) {
      return null;
    }

    if (actor.role === Role.DEALER) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: actor.id },
        select: { id: true },
      });

      const ownedDealerIds = dealers.map((dealer) => dealer.id);

      if (ownedDealerIds.length === 0 || (requestedDealerId && !ownedDealerIds.includes(requestedDealerId))) {
        return { hasGrantAccess: false, ownedDealerIds: [] };
      }

      return {
        hasGrantAccess: true,
        ownedDealerIds,
      };
    }

    if (actor.role === Role.BROKER) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId: actor.id },
        select: { id: true, dealerId: true },
      });

      if (!broker || (requestedDealerId && broker.dealerId !== requestedDealerId) || (requestedBrokerId && broker.id !== requestedBrokerId)) {
        return { hasGrantAccess: false, hideUnscheduled: false };
      }

      return {
        hasGrantAccess: true,
        brokerId: broker.id,
        hideUnscheduled: false,
      };
    }

    if (actor.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: actor.id },
        select: {
          id: true,
          dealerId: true,
          policy: {
            select: {
              canSeeAuctionName: true,
              canSeeSellerName: true,
              canSeeMaxBid: true,
              canSeeUnscheduledVehicles: true,
            },
          },
        },
      });

      if (!customer || (requestedDealerId && customer.dealerId !== requestedDealerId)) {
        return { hasGrantAccess: false, accessibleAuctionAccountIds: [] as string[], hideUnscheduled: false };
      }

      const grants = await this.prisma.auctionAccountAccessGrant.findMany({
        where: {
          dealerId: customer.dealerId,
          ...this.activeGrantWhere(),
          OR: [
            { customerId: customer.id },
            { brokerId: null, customerId: null },
          ],
        },
        select: {
          auctionAccountId: true,
        },
      });

      const accessibleAuctionAccountIds = Array.from(new Set(grants.map((grant) => grant.auctionAccountId)));

      return {
        hasGrantAccess: accessibleAuctionAccountIds.length > 0,
        accessibleAuctionAccountIds,
        hideAuctionName: customer.policy ? !customer.policy.canSeeAuctionName : false,
        hideSellerName: customer.policy ? !customer.policy.canSeeSellerName : false,
        hideMaxBid: customer.policy ? !customer.policy.canSeeMaxBid : false,
        hideUnscheduled: customer.policy ? !customer.policy.canSeeUnscheduledVehicles : false,
      };
    }

    return null;
  }

  async create(dto: CreateVehicleDto): Promise<Vehicle> {
    await this.ensureRelations(dto.dealerId, dto.brokerId, dto.customerId, dto.auctionAccountId);

    const existingLot = await this.prisma.vehicle.findFirst({
      where: {
        dealerId: dto.dealerId,
        lotNumber: dto.lotNumber,
      },
    });

    if (existingLot) {
      throw new BadRequestException('Lot number already exists for this dealer');
    }

    return this.prisma.vehicle.create({
      data: dto,
    });
  }

  async findAll(query: VehicleQueryDto, actor?: AuthUser): Promise<PaginatedResponse<Vehicle>> {
    const { limit, offset } = normalizePagination(query);
    const search = query.search?.trim();
    const visibility = actor ? await this.resolveActorVisibility(actor, query.dealerId, query.brokerId) : null;

    if (visibility && !visibility.hasGrantAccess) {
      return {
        data: [],
        total: 0,
        limit,
        offset,
      };
    }

    const roleScopedDealerFilter = visibility?.ownedDealerIds
      ? query.dealerId
        ? query.dealerId
        : { in: visibility.ownedDealerIds }
      : query.dealerId;

    const roleScopedBrokerFilter = visibility?.brokerId ?? query.brokerId;

    const andFilters: Prisma.VehicleWhereInput[] = [];

    if (actor && actor.role !== Role.CUSTOMER && !query.status) {
      andFilters.push({
        OR: [
          { purchase: { isNot: null } },
          { status: 'won' },
        ],
      });
    }

    if (search) {
      andFilters.push({
        OR: [
          { lotNumber: { contains: search, mode: 'insensitive' } },
          { make: { contains: search, mode: 'insensitive' } },
          { model: { contains: search, mode: 'insensitive' } },
          { vin: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
          { damage: { contains: search, mode: 'insensitive' } },
          { dealer: { is: { name: { contains: search, mode: 'insensitive' } } } },
          { broker: { is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } } } },
          { customer: { is: { user: { is: { name: { contains: search, mode: 'insensitive' } } } } } },
        ],
      });
    }

    const where: Prisma.VehicleWhereInput = {
      status: query.status,
      dealerId: roleScopedDealerFilter,
      ...(visibility?.accessibleAuctionAccountIds?.length
        ? { auctionAccountId: { in: visibility.accessibleAuctionAccountIds } }
        : {}),
      brokerId: roleScopedBrokerFilter,
      customerId: query.customerId,
      platform: query.platform,
      ...(visibility?.hideUnscheduled ? { auctionDate: { not: null } } : {}),
      ...(andFilters.length ? { AND: andFilters } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.vehicle.findMany({
        where,
        include: this.mobileVehicleInclude,
        orderBy: {
          createdAt: 'desc',
        },
        skip: offset,
        take: limit,
      }),
      this.prisma.vehicle.count({ where }),
    ]);

    return {
      data: data.map((vehicle) => this.applyVisibility(vehicle, visibility)),
      total,
      limit,
      offset,
    };
  }

  async findAllForUser(userId: string, query: VehicleQueryDto): Promise<PaginatedResponse<Vehicle>> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, email: true } });
    if (!user) {
      return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
    }

    if (user.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findFirst({ where: { userId }, select: { id: true } });
      if (!customer) {
        return { data: [], total: 0, limit: query.limit ?? 10, offset: query.offset ?? 0 };
      }

      return this.findAll({ ...query, customerId: customer.id }, {
        id: user.id,
        email: user.email,
        role: user.role as Role,
      });
    }

    return this.findAll(query, {
      id: user.id,
      email: user.email,
      role: user.role as Role,
    });
  }

  async findOne(id: string): Promise<Vehicle> {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id } });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    return vehicle;
  }

  async findOneDetailed(id: string, actor?: AuthUser) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        ...this.mobileVehicleInclude,
        purchase: {
          select: {
            id: true,
            finalPrice: true,
            fees: true,
            totalCost: true,
            createdAt: true,
            invoice: {
              select: {
                id: true,
                externalInvoiceNo: true,
                status: true,
                subtotal: true,
                fees: true,
                total: true,
                dueAt: true,
                issuedAt: true,
                paidAt: true,
                payments: {
                  where: {
                    status: 'posted',
                  },
                  select: {
                    amount: true,
                  },
                },
              },
            },
          },
        },
        bids: {
          orderBy: {
            createdAt: 'desc',
          },
          take: 10,
          select: {
            id: true,
            amount: true,
            status: true,
            createdAt: true,
            broker: {
              select: {
                id: true,
                user: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!vehicle) {
      throw new NotFoundException('Vehicle not found');
    }

    const detailedVehicle = {
      ...vehicle,
      purchase: this.decoratePurchaseDetails(vehicle.purchase),
    };

    if (actor?.role === Role.DEALER) {
      const dealerVisibility = await this.resolveActorVisibility(actor, vehicle.dealerId);

      if (!dealerVisibility?.hasGrantAccess || !dealerVisibility.ownedDealerIds?.includes(vehicle.dealerId)) {
        throw new ForbiddenException('You do not have access to this vehicle view');
      }

      return detailedVehicle;
    }

    if (actor?.role === Role.BROKER) {
      const brokerVisibility = await this.resolveActorVisibility(actor, vehicle.dealerId, vehicle.brokerId);

      if (!brokerVisibility?.hasGrantAccess || brokerVisibility.brokerId !== vehicle.brokerId) {
        throw new ForbiddenException('You do not have access to this vehicle view');
      }

      return detailedVehicle;
    }

    const visibility = actor ? await this.resolveActorVisibility(actor, vehicle.dealerId) : null;

    if (actor?.role === Role.CUSTOMER && visibility && (!visibility.hasGrantAccess || !vehicle.auctionAccountId || !visibility.accessibleAuctionAccountIds?.includes(vehicle.auctionAccountId))) {
      throw new ForbiddenException('You do not have an active auction account grant for this vehicle view');
    }

    return this.applyVisibility(detailedVehicle, visibility);
  }

  async update(id: string, dto: UpdateVehicleDto): Promise<Vehicle> {
    const current = await this.findOne(id);

    if (dto.brokerId || dto.customerId || dto.auctionAccountId !== undefined) {
      await this.ensureRelations(
        current.dealerId,
        dto.brokerId ?? current.brokerId,
        dto.customerId ?? current.customerId,
        dto.auctionAccountId === undefined ? current.auctionAccountId : dto.auctionAccountId,
      );
    }

    if (dto.lotNumber && dto.lotNumber !== current.lotNumber) {
      const existingLot = await this.prisma.vehicle.findFirst({
        where: {
          dealerId: current.dealerId,
          lotNumber: dto.lotNumber,
          NOT: {
            id,
          },
        },
      });

      if (existingLot) {
        throw new BadRequestException('Lot number already exists for this dealer');
      }
    }

    return this.prisma.vehicle.update({
      where: { id },
      data: dto,
    });
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);

    await this.prisma.softDelete('vehicle', { id });
  }

  private async ensureRelations(dealerId: string, brokerId: string, customerId: string, auctionAccountId?: string | null): Promise<void> {
    const [dealer, broker, customer, auctionAccount] = await Promise.all([
      this.prisma.dealer.findUnique({ where: { id: dealerId } }),
      this.prisma.broker.findUnique({ where: { id: brokerId } }),
      this.prisma.customer.findUnique({ where: { id: customerId } }),
      auctionAccountId ? this.prisma.auctionAccount.findUnique({ where: { id: auctionAccountId } }) : null,
    ]);

    if (!dealer) {
      throw new BadRequestException('Dealer does not exist');
    }

    if (!broker) {
      throw new BadRequestException('Broker does not exist');
    }

    if (!customer) {
      throw new BadRequestException('Customer does not exist');
    }

    if (broker.dealerId !== dealerId) {
      throw new BadRequestException('Broker is not assigned to this dealer');
    }

    if (customer.dealerId !== dealerId) {
      throw new BadRequestException('Customer is not assigned to this dealer');
    }

    if (auctionAccount && auctionAccount.dealerId !== dealerId) {
      throw new BadRequestException('Auction account is not assigned to this dealer');
    }
  }

  private applyVisibility(vehicle: any, visibility: {
    hasGrantAccess: boolean;
    hideAuctionName?: boolean;
    hideSellerName?: boolean;
    hideMaxBid?: boolean;
    hideUnscheduled?: boolean;
  } | null) {
    if (!visibility || !visibility.hasGrantAccess) {
      return vehicle;
    }

    const nextVehicle = { ...vehicle };

    if (visibility.hideAuctionName && 'saleTitle' in nextVehicle) {
      nextVehicle.saleTitle = null;
    }

    if (visibility.hideSellerName) {
      if ('sellerName' in nextVehicle) {
        nextVehicle.sellerName = null;
      }

      if ('sellerHighlights' in nextVehicle) {
        nextVehicle.sellerHighlights = [];
      }
    }

    if (visibility.hideMaxBid && Array.isArray(nextVehicle.bids)) {
      nextVehicle.bids = [];
    }

    return nextVehicle;
  }

  private decoratePurchaseDetails(purchase: any) {
    if (!purchase) {
      return purchase;
    }

    return {
      ...purchase,
      invoice: this.buildInvoiceSummary(purchase.invoice),
    };
  }

  private buildInvoiceSummary(invoice: any) {
    if (!invoice) {
      return null;
    }

    const amountPaid = invoice.payments.reduce((sum: number, payment: { amount: Prisma.Decimal | number | string }) => {
      return sum + Number(payment.amount);
    }, 0);
    const total = Number(invoice.total ?? 0);
    const { payments, ...invoiceWithoutPayments } = invoice;

    return {
      ...invoiceWithoutPayments,
      amountPaid: Number(amountPaid.toFixed(2)),
      balanceDue: Number(Math.max(total - amountPaid, 0).toFixed(2)),
      paymentsCount: payments.length,
    };
  }
}
