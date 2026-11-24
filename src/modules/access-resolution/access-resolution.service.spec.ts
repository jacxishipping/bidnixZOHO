import { Role } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { AccessResolutionService } from './access-resolution.service';

describe('AccessResolutionService', () => {
  let prisma: {
    customerAccountPolicy: { findUnique: jest.Mock };
    auctionAccount: { findMany: jest.Mock; findFirst: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock; findFirst: jest.Mock };
    dealer: { findMany: jest.Mock };
    customer: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    vehicle: { findUnique: jest.Mock };
  };
  let service: AccessResolutionService;

  beforeEach(() => {
    prisma = {
      customerAccountPolicy: { findUnique: jest.fn().mockResolvedValue(null) },
      auctionAccount: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      auctionAccountAccessGrant: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      dealer: { findMany: jest.fn().mockResolvedValue([]) },
      customer: { findUnique: jest.fn().mockResolvedValue(null) },
      broker: { findUnique: jest.fn().mockResolvedValue(null) },
      vehicle: { findUnique: jest.fn().mockResolvedValue(null) },
    };

    service = new AccessResolutionService(prisma as unknown as PrismaService);
  });

  describe('hasActiveGrantForAccount', () => {
    it('returns true for admin regardless of grants', async () => {
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

      const result = await service.hasActiveGrantForAccount('user-1', Role.admin, 'account-1');
      expect(result).toBe(true);
      expect(prisma.auctionAccountAccessGrant.findFirst).not.toHaveBeenCalled();
    });

    it('returns true for dealer only when dealer owns the account', async () => {
      prisma.auctionAccount.findFirst.mockResolvedValueOnce({ id: 'account-1' });
      const owned = await service.hasActiveGrantForAccount('user-1', Role.dealer, 'account-1');
      expect(owned).toBe(true);

      prisma.auctionAccount.findFirst.mockResolvedValueOnce(null);
      const foreign = await service.hasActiveGrantForAccount('user-1', Role.dealer, 'account-2');
      expect(foreign).toBe(false);
    });

    it('returns false when customer profile does not exist', async () => {
      prisma.customer.findUnique.mockResolvedValue(null);

      const result = await service.hasActiveGrantForAccount('user-1', Role.customer, 'account-1');
      expect(result).toBe(false);
    });

    it('returns false when no active grant exists for the customer', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

      const result = await service.hasActiveGrantForAccount('user-1', Role.customer, 'account-1');
      expect(result).toBe(false);
    });

    it('returns true when an active grant exists for the customer', async () => {
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({ id: 'grant-1' });

      const result = await service.hasActiveGrantForAccount('user-1', Role.customer, 'account-1');
      expect(result).toBe(true);
    });

    it('returns false when broker profile does not exist', async () => {
      prisma.broker.findUnique.mockResolvedValue(null);

      const result = await service.hasActiveGrantForAccount('user-1', Role.broker, 'account-1');
      expect(result).toBe(false);
    });

    it('returns true when an active grant exists for the broker', async () => {
      prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({ id: 'grant-1' });

      const result = await service.hasActiveGrantForAccount('user-1', Role.broker, 'account-1');
      expect(result).toBe(true);
    });
  });

  describe('resolveGrantFlagsForAccount', () => {
    it('returns null when no active grant exists', async () => {
      prisma.customer.findUnique.mockResolvedValue({ dealerId: 'dealer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

      const result = await service.resolveGrantFlagsForAccount('customer-1', 'account-1');
      expect(result).toBeNull();
    });

    it('returns grant flags when an active grant exists', async () => {
      const flags = {
        canViewLiveBids: true,
        canPlacePreBids: true,
        canPlaceLiveBids: false,
        canViewInvoices: true,
        canViewPayments: false,
        hideAuctionCredentials: false,
        hideMaxBidFromCustomer: true,
        requireLogoutCode: false,
      };
      prisma.customer.findUnique.mockResolvedValue({ dealerId: 'dealer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(flags);

      const result = await service.resolveGrantFlagsForAccount('customer-1', 'account-1');
      expect(result).toEqual(flags);
    });
  });

  describe('resolveCustomerVisibility', () => {
    it('returns default visibility mask when no policy exists', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);

      const result = await service.resolveCustomerVisibility('customer-1');
      expect(result.allowLiveBidding).toBe(true);
      expect(result.allowPreBidding).toBe(true);
      expect(result.hiddenAccountIds).toHaveLength(0);
    });

    it('applies policy flags when policy exists', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue({
        canSeeAuctionName: false,
        canSeeSellerName: true,
        canSeeExactFees: false,
        canSeeMaxBid: false,
        canSeeUnscheduledVehicles: false,
        allowLiveBidding: false,
        allowPreBidding: true,
      });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);

      const result = await service.resolveCustomerVisibility('customer-1');
      expect(result.canSeeAuctionName).toBe(false);
      expect(result.allowLiveBidding).toBe(false);
    });

    it('includes hidden account IDs from grants with hideAuctionCredentials', async () => {
      prisma.customerAccountPolicy.findUnique.mockResolvedValue(null);
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        { auctionAccountId: 'account-1', hideAuctionCredentials: true },
        { auctionAccountId: 'account-2', hideAuctionCredentials: false },
      ]);

      const result = await service.resolveCustomerVisibility('customer-1');
      expect(result.hiddenAccountIds).toEqual(['account-1']);
    });
  });
});
