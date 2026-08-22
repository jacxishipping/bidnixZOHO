import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { ActivityService } from './activity.service';

describe('ActivityService', () => {
  let prisma: {
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock; findMany: jest.Mock };
    customer: { findUnique: jest.Mock; findMany: jest.Mock };
    user: { findMany: jest.Mock };
    auctionAccount: { findMany: jest.Mock };
    vehicle: { findMany: jest.Mock };
    bid: { findMany: jest.Mock };
    activityEvent: { findMany: jest.Mock; count: jest.Mock };
  };
  let service: ActivityService;

  beforeEach(() => {
    prisma = {
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn(), findMany: jest.fn() },
      customer: { findUnique: jest.fn(), findMany: jest.fn() },
      user: { findMany: jest.fn() },
      auctionAccount: { findMany: jest.fn() },
      vehicle: { findMany: jest.fn() },
      bid: { findMany: jest.fn() },
      activityEvent: { findMany: jest.fn(), count: jest.fn() },
    };

    service = new ActivityService(prisma as unknown as PrismaService);
  });

  it('scopes dealer activity to the dealer workspace', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{}, { dealerId: { in: ['dealer-1'] } }],
        },
      }),
    );
  });

  it('scopes broker activity to their assigned work and direct actions', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1' });
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'broker-user-1', email: 'broker@example.com', role: Role.BROKER },
    );

    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{}, { OR: [{ brokerId: 'broker-1' }, { actorUserId: 'broker-user-1' }] }],
        },
      }),
    );
  });

  it('filters activity by auction account id', async () => {
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    await service.findAll(
      { auctionAccountId: 'account-1' },
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ auctionAccountId: 'account-1' }),
      }),
    );
  });

  it('returns actor-owned activity even when a dealer has no linked dealer record', async () => {
    prisma.dealer.findMany.mockResolvedValue([]);
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    const result = await service.findAll(
      {},
      { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(result).toEqual({ data: [], total: 0, limit: 10, offset: 0 });
    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          AND: [{}, { dealerId: { in: [] } }],
        },
      }),
    );
  });

  it('hydrates watchlist events with vehicle reference chips from metadata', async () => {
    prisma.activityEvent.findMany.mockResolvedValue([
      {
        id: 'event-1',
        actorUserId: null,
        dealerId: null,
        brokerId: null,
        customerId: null,
        auctionAccountId: null,
        vehicleId: null,
        bidId: null,
        invoiceId: null,
        type: 'watchlist_added',
        title: 'Lot watchlist item added',
        body: 'Added COPART lot 55500012 in the personal watchlist.',
        metadata: {
          platform: 'copart',
          lotNumber: '55500012',
          saleTitle: 'Browser Review Vehicle',
        },
        createdAt: new Date('2026-05-01T09:45:20.000Z'),
        updatedAt: new Date('2026-05-01T09:45:20.000Z'),
      },
    ]);
    prisma.activityEvent.count.mockResolvedValue(1);

    const result = await service.findAll(
      {},
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(result.data[0]?.references).toEqual([
      {
        id: 'copart:55500012',
        kind: 'vehicle',
        label: 'Browser Review Vehicle • COPART lot 55500012',
      },
    ]);
  });
});
