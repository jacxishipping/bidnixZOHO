import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { BrokerWorkspaceService } from './broker-workspace.service';

describe('BrokerWorkspaceService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    dealer: { findMany: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    vehicle: { findUnique: jest.Mock };
    watchlistItem: {
      findMany: jest.Mock;
      upsert: jest.Mock;
      deleteMany: jest.Mock;
      findFirst: jest.Mock;
    };
    savedSearch: {
      findMany: jest.Mock;
      create: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let activity: { record: jest.Mock };
  let service: BrokerWorkspaceService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      dealer: { findMany: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      vehicle: { findUnique: jest.fn() },
      watchlistItem: {
        findMany: jest.fn(),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
        findFirst: jest.fn(),
      },
      savedSearch: {
        findMany: jest.fn(),
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new BrokerWorkspaceService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
  });

  it('allows customers to add watchlist items from assigned inventory', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.customer });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      customerId: 'customer-1',
      brokerId: 'broker-1',
      lotNumber: 'LOT123',
    });
    prisma.watchlistItem.upsert.mockResolvedValue({ id: 'watchlist-1', vehicleId: 'vehicle-1' });

    const result = await service.addToWatchlist('user-1', { vehicleId: 'vehicle-1' });

    expect(result.id).toBe('watchlist-1');
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'watchlist_added',
        customerId: 'customer-1',
      }),
    );
  });

  it('rejects customers who try to watchlist unassigned vehicles', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.customer });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      customerId: 'customer-2',
      brokerId: 'broker-1',
      lotNumber: 'LOT123',
    });

    await expect(service.addToWatchlist('user-1', { vehicleId: 'vehicle-1' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects users without broker or customer roles', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.dealer });

    await expect(service.getWatchlist('user-1')).rejects.toThrow(ForbiddenException);
  });

  it('lets dealers review tracked inventory watchlists across owned dealerships', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.dealer });
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.watchlistItem.findMany.mockResolvedValue([]);

    await service.getDealerWatchlist('dealer-user-1');

    expect(prisma.watchlistItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { vehicle: { dealerId: { in: ['dealer-1'] } } },
      }),
    );
  });

  it('allows customers to create searches under their own ownership', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.customer });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.savedSearch.create.mockResolvedValue({ id: 'search-1', name: 'Late model SUVs' });

    await expect(
      service.createSavedSearch('customer-user-1', { name: 'Late model SUVs' }),
    ).resolves.toEqual({ id: 'search-1', name: 'Late model SUVs' });
    expect(prisma.savedSearch.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ brokerId: null, customerId: 'customer-1' }),
    });
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'saved_search_created', customerId: 'customer-1' }),
    );
  });

  it('lets brokers review saved searches for customers on their active grants', async () => {
    prisma.user.findUnique.mockResolvedValue({ role: Role.broker });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
      { customerId: 'customer-1' },
      { customerId: 'customer-1' },
    ]);
    prisma.savedSearch.findMany.mockResolvedValue([]);

    await service.getCustomerSavedSearchesForBroker('broker-user-1');

    expect(prisma.savedSearch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { customerId: { in: ['customer-1'] } } }),
    );
  });
});
