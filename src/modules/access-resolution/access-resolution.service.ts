import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Role } from '@prisma/client';

export interface VisibilityMask {
  canSeeAuctionName: boolean;
  canSeeSellerName: boolean;
  canSeeExactFees: boolean;
  canSeeMaxBid: boolean;
  canSeeUnscheduledVehicles: boolean;
  allowLiveBidding: boolean;
  allowPreBidding: boolean;
  hiddenAccountIds: string[];
}

@Injectable()
export class AccessResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveCustomerVisibility(customerId: string): Promise<VisibilityMask> {
    const policy = await this.prisma.customerAccountPolicy.findUnique({
      where: { customerId },
    });

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        customerId,
        status: 'active',
      },
    });

    const hiddenAccounts = grants
      .filter((g) => g.hideAuctionCredentials)
      .map((g) => g.auctionAccountId);

    if (!policy) {
      return {
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeExactFees: false,
        canSeeMaxBid: false,
        canSeeUnscheduledVehicles: false,
        allowLiveBidding: true,
        allowPreBidding: true,
        hiddenAccountIds: hiddenAccounts,
      };
    }

    return {
      canSeeAuctionName: policy.canSeeAuctionName,
      canSeeSellerName: policy.canSeeSellerName,
      canSeeExactFees: policy.canSeeExactFees,
      canSeeMaxBid: policy.canSeeMaxBid,
      canSeeUnscheduledVehicles: policy.canSeeUnscheduledVehicles,
      allowLiveBidding: policy.allowLiveBidding,
      allowPreBidding: policy.allowPreBidding,
      hiddenAccountIds: hiddenAccounts,
    };
  }

  async resolveAccessibleAccounts(userId: string, role: Role): Promise<string[]> {
    if (role === Role.admin) {
      // Admins see all
      const accounts = await this.prisma.auctionAccount.findMany({ select: { id: true } });
      return accounts.map((a) => a.id);
    }

    if (role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({ where: { ownerId: userId }, select: { id: true } });
      const dealerIds = dealers.map((d) => d.id);
      const accounts = await this.prisma.auctionAccount.findMany({
        where: { dealerId: { in: dealerIds } },
        select: { id: true },
      });
      return accounts.map((a) => a.id);
    }

    let customerId: string | undefined;
    let brokerId: string | undefined;

    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({ where: { userId } });
      if (customer) customerId = customer.id;
    } else if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({ where: { userId } });
      if (broker) brokerId = broker.id;
    }

    if (!customerId && !brokerId) return [];

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        OR: [
          { customerId: customerId || undefined },
          { brokerId: brokerId || undefined },
        ],
        status: 'active',
      },
      select: { auctionAccountId: true },
    });

    return [...new Set(grants.map((g) => g.auctionAccountId))];
  }

  async canAccessVehicle(vehicleId: string, userId: string, role: Role): Promise<boolean> {
    if (role === Role.admin) return true;

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: {
        dealer: true,
      },
    });

    if (!vehicle) return false;

    if (role === Role.dealer) {
      return vehicle.dealer.ownerId === userId;
    }

    const accessibleAccounts = await this.resolveAccessibleAccounts(userId, role);

    if (vehicle.auctionAccountId && accessibleAccounts.includes(vehicle.auctionAccountId)) {
      return true;
    }

    // Direct assignment check
    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({ where: { userId } });
      return vehicle.customerId === customer?.id;
    }

    if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({ where: { userId } });
      return vehicle.brokerId === broker?.id;
    }

    return false;
  }
}
