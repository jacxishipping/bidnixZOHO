import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';

import { AnalyticsService, DashboardAnalytics } from './analytics.service';

describe('AnalyticsService', () => {
  let prisma: {
    dealer: { count: jest.Mock; findMany: jest.Mock };
    broker: { count: jest.Mock; findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    bid: { count: jest.Mock; groupBy: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let service: AnalyticsService;

  const emptyOverview = { totalDealers: 0, totalBrokers: 0, bidsToday: 0, winsToday: 0 };

  beforeEach(() => {
    prisma = {
      dealer: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      broker: {
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      customer: { findUnique: jest.fn().mockResolvedValue(null) },
      auctionAccountAccessGrant: { findMany: jest.fn().mockResolvedValue([]) },
      bid: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    service = new AnalyticsService(prisma as unknown as PrismaService);
  });

  describe('getDashboard', () => {
    const adminActor: AuthUser = { id: 'admin-1', email: 'admin@test.com', role: Role.ADMIN };
    const dealerActor: AuthUser = {
      id: 'dealer-owner-1',
      email: 'dealer@test.com',
      role: Role.DEALER,
    };
    const brokerActor: AuthUser = { id: 'broker-1', email: 'broker@test.com', role: Role.BROKER };
    const customerActor: AuthUser = {
      id: 'customer-1',
      email: 'customer@test.com',
      role: Role.CUSTOMER,
    };

    it('returns dashboard data for admin with global scope', async () => {
      prisma.dealer.count.mockResolvedValue(5);
      prisma.broker.count.mockResolvedValue(12);
      prisma.bid.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
      prisma.bid.groupBy.mockResolvedValue([
        { status: 'won', _count: { _all: 10 } },
        { status: 'lost', _count: { _all: 5 } },
        { status: 'outbid', _count: { _all: 4 } },
      ]);

      const result = await service.getDashboard(adminActor);

      expect(result.overview.totalDealers).toBe(5);
      expect(result.overview.totalBrokers).toBe(12);
      expect(result.charts.winsVsLosses).toEqual({ wins: 10, losses: 9 });
      expect(result.charts.bidsOverTime).toHaveLength(14);
    });

    it('returns empty dashboard for dealer with no dealers', async () => {
      prisma.dealer.findMany.mockResolvedValue([]);

      const result = await service.getDashboard(dealerActor);

      expect(result.overview).toEqual(emptyOverview);
    });

    it('scopes to dealer ids for dealer role', async () => {
      prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
      prisma.broker.count.mockResolvedValue(3);
      prisma.bid.count.mockResolvedValue(0);
      prisma.bid.groupBy.mockResolvedValue([]);

      const result = await service.getDashboard(dealerActor);

      // For dealer, totalDealers should be the count of their dealer IDs
      expect(result.overview.totalDealers).toBe(1);
    });

    it('returns empty data for broker role without an assigned broker profile', async () => {
      const result = await service.getDashboard(brokerActor);

      expect(result.overview).toEqual(emptyOverview);
    });

    it('scopes broker analytics to the assigned dealer and granted auction accounts', async () => {
      prisma.broker.findUnique
        .mockResolvedValueOnce({ dealerId: 'dealer-1' })
        .mockResolvedValueOnce({ id: 'broker-profile-1' });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        { auctionAccountId: 'account-1' },
      ]);
      prisma.broker.count.mockResolvedValue(4);
      prisma.bid.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
      prisma.bid.groupBy.mockResolvedValue([{ status: 'won', _count: { _all: 3 } }]);

      const result = await service.getDashboard(brokerActor);

      expect(result.overview.totalDealers).toBe(1);
      expect(result.overview.totalBrokers).toBe(4);
      expect(prisma.broker.count).toHaveBeenCalledWith({
        where: {
          dealerId: {
            in: ['dealer-1'],
          },
        },
      });
      expect(prisma.bid.count).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: expect.objectContaining({
            vehicle: {
              auctionAccountId: {
                in: ['account-1'],
              },
            },
          }),
        }),
      );
    });

    it('scopes customer analytics to the assigned dealer and granted auction accounts', async () => {
      prisma.customer.findUnique
        .mockResolvedValueOnce({ dealerId: 'dealer-9' })
        .mockResolvedValueOnce({ id: 'customer-profile-1' });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        { auctionAccountId: 'account-9' },
      ]);
      prisma.broker.count.mockResolvedValue(2);
      prisma.bid.count.mockResolvedValueOnce(1).mockResolvedValueOnce(1);
      prisma.bid.groupBy.mockResolvedValue([{ status: 'lost', _count: { _all: 2 } }]);

      const result = await service.getDashboard(customerActor);

      expect(result.overview.totalDealers).toBe(1);
      expect(result.overview.totalBrokers).toBe(2);
      expect(prisma.bid.count).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: expect.objectContaining({
            vehicle: {
              auctionAccountId: {
                in: ['account-9'],
              },
            },
          }),
        }),
      );
    });

    it('serves cached result on second call within TTL', async () => {
      prisma.dealer.count.mockResolvedValue(5);
      prisma.broker.count.mockResolvedValue(10);
      prisma.bid.count.mockResolvedValue(0);
      prisma.bid.groupBy.mockResolvedValue([]);

      const first = await service.getDashboard(adminActor);
      const second = await service.getDashboard(adminActor);

      expect(first).toBe(second);
      // computeDashboard should only be called once
      expect(prisma.dealer.count).toHaveBeenCalledTimes(1);
    });
  });

  describe('fillMissingDays', () => {
    it('pads 14 days of data even with no input rows', async () => {
      prisma.dealer.count.mockResolvedValue(1);
      prisma.broker.count.mockResolvedValue(0);
      prisma.bid.count.mockResolvedValue(0);
      prisma.bid.groupBy.mockResolvedValue([]);

      const result: DashboardAnalytics = await service.getDashboard({
        id: 'admin-1',
        email: 'admin@test.com',
        role: Role.ADMIN,
      });

      expect(result.charts.bidsOverTime).toHaveLength(14);
      expect(result.charts.bidsOverTime.every((d) => d.bids === 0)).toBe(true);
    });
  });
});
