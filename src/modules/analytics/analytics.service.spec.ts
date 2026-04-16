import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';

import { AnalyticsService, DashboardAnalytics } from './analytics.service';

describe('AnalyticsService', () => {
  let prisma: {
    dealer: { count: jest.Mock; findMany: jest.Mock };
    broker: { count: jest.Mock };
    bid: { count: jest.Mock; groupBy: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let service: AnalyticsService;

  const emptyOverview = { totalDealers: 0, totalBrokers: 0, bidsToday: 0, winsToday: 0 };

  beforeEach(() => {
    prisma = {
      dealer: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
      broker: { count: jest.fn().mockResolvedValue(0) },
      bid: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    service = new AnalyticsService(prisma as unknown as PrismaService);
  });

  describe('getDashboard', () => {
    const adminActor: AuthUser = { id: 'admin-1', email: 'admin@test.com', role: Role.ADMIN };
    const dealerActor: AuthUser = { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER };
    const brokerActor: AuthUser = { id: 'broker-1', email: 'broker@test.com', role: Role.BROKER };

    it('returns dashboard data for admin with global scope', async () => {
      prisma.dealer.count.mockResolvedValue(5);
      prisma.broker.count.mockResolvedValue(12);
      prisma.bid.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
      prisma.bid.groupBy.mockResolvedValue([
        { status: 'won', _count: { _all: 10 } },
        { status: 'lost', _count: { _all: 5 } },
      ]);

      const result = await service.getDashboard(adminActor);

      expect(result.overview.totalDealers).toBe(5);
      expect(result.overview.totalBrokers).toBe(12);
      expect(result.charts.winsVsLosses).toEqual({ wins: 10, losses: 5 });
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

    it('returns empty data for broker role', async () => {
      const result = await service.getDashboard(brokerActor);

      expect(result.overview).toEqual(emptyOverview);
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
