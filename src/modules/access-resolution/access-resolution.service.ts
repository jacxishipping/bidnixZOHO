import { Injectable } from '@nestjs/common';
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

export interface GrantFlags {
  canViewLiveBids: boolean;
  canPlacePreBids: boolean;
  canPlaceLiveBids: boolean;
  canViewInvoices: boolean;
  canViewPayments: boolean;
  hideAuctionCredentials: boolean;
  hideMaxBidFromCustomer: boolean;
  requireLogoutCode: boolean;
}

@Injectable()
export class AccessResolutionService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Shared active grant filter ────────────────────────────────────

  private activeGrantConditions() {
    const now = new Date();
    return {
      status: 'active' as const,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    };
  }

  // ── Customer visibility mask ──────────────────────────────────────

  async resolveCustomerVisibility(customerId: string): Promise<VisibilityMask> {
    const policy = await this.prisma.customerAccountPolicy.findUnique({
      where: { customerId },
    });

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        customerId,
        ...this.activeGrantConditions(),
      },
      select: { auctionAccountId: true, hideAuctionCredentials: true },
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

  // ── Accessible account IDs for a user ────────────────────────────

  async resolveAccessibleAccounts(userId: string, role: Role): Promise<string[]> {
    if (role === Role.admin) {
      const accounts = await this.prisma.auctionAccount.findMany({
        where: { deletedAt: null },
        select: { id: true },
      });
      return accounts.map((a) => a.id);
    }

    if (role === Role.dealer) {
      const dealers = await this.prisma.dealer.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true },
      });
      const dealerIds = dealers.map((d) => d.id);
      const accounts = await this.prisma.auctionAccount.findMany({
        where: { dealerId: { in: dealerIds }, deletedAt: null },
        select: { id: true },
      });
      return accounts.map((a) => a.id);
    }

    let customerId: string | undefined;
    let brokerId: string | undefined;

    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId, deletedAt: null },
        select: { id: true },
      });
      if (customer) customerId = customer.id;
    } else if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId, deletedAt: null },
        select: { id: true },
      });
      if (broker) brokerId = broker.id;
    }

    if (!customerId && !brokerId) return [];

    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        ...this.activeGrantConditions(),
        OR: [...(customerId ? [{ customerId }] : []), ...(brokerId ? [{ brokerId }] : [])],
      },
      select: { auctionAccountId: true },
    });

    return [...new Set(grants.map((g) => g.auctionAccountId))];
  }

  // ── Check if a user has an active grant for a specific account ───

  async hasActiveGrantForAccount(
    userId: string,
    role: Role,
    auctionAccountId: string,
  ): Promise<boolean> {
    if (role === Role.admin) return true;

    if (role === Role.dealer) {
      const owned = await this.prisma.auctionAccount.findFirst({
        where: {
          id: auctionAccountId,
          deletedAt: null,
          dealer: { ownerId: userId },
        },
        select: { id: true },
      });
      return Boolean(owned);
    }

    let customerId: string | undefined;
    let brokerId: string | undefined;
    let dealerId: string | undefined;

    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId, deletedAt: null },
        select: { id: true, dealerId: true },
      });
      customerId = customer?.id;
      dealerId = customer?.dealerId;
    } else if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId, deletedAt: null },
        select: { id: true, dealerId: true },
      });
      brokerId = broker?.id;
      dealerId = broker?.dealerId;
    }

    if ((!customerId && !brokerId) || !dealerId) return false;

    const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
      where: {
        auctionAccountId,
        dealerId,
        ...this.activeGrantConditions(),
        OR: [
          ...(customerId ? [{ customerId }, { brokerId: null, customerId: null }] : []),
          ...(brokerId ? [{ brokerId }, { brokerId: null, customerId: null }] : []),
        ],
      },
      select: { id: true },
    });

    return Boolean(grant);
  }

  // ── Resolve grant flags for a customer on a specific account ─────

  async resolveGrantFlagsForAccount(
    customerId: string,
    auctionAccountId: string,
  ): Promise<GrantFlags | null> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { dealerId: true },
    });

    if (!customer) return null;

    const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
      where: {
        auctionAccountId,
        dealerId: customer.dealerId,
        ...this.activeGrantConditions(),
        OR: [{ customerId }, { brokerId: null, customerId: null }],
      },
      select: {
        canViewLiveBids: true,
        canPlacePreBids: true,
        canPlaceLiveBids: true,
        canViewInvoices: true,
        canViewPayments: true,
        hideAuctionCredentials: true,
        hideMaxBidFromCustomer: true,
        requireLogoutCode: true,
      },
    });

    return grant;
  }

  // ── Vehicle access check ──────────────────────────────────────────

  async canAccessVehicle(vehicleId: string, userId: string, role: Role): Promise<boolean> {
    if (role === Role.admin) return true;

    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id: vehicleId },
      select: {
        dealerId: true,
        auctionAccountId: true,
        customerId: true,
        brokerId: true,
        dealer: { select: { ownerId: true } },
      },
    });

    if (!vehicle) return false;

    if (role === Role.dealer) {
      return vehicle.dealer.ownerId === userId;
    }

    if (vehicle.auctionAccountId) {
      const hasGrant = await this.hasActiveGrantForAccount(userId, role, vehicle.auctionAccountId);
      if (hasGrant) return true;
    }

    // Direct assignment check fallback
    if (role === Role.customer) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId },
        select: { id: true },
      });
      return vehicle.customerId === customer?.id;
    }

    if (role === Role.broker) {
      const broker = await this.prisma.broker.findUnique({
        where: { userId },
        select: { id: true },
      });
      return vehicle.brokerId === broker?.id;
    }

    return false;
  }
}
