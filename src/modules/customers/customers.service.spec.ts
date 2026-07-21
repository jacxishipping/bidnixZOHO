import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  let prisma: {
    customer: { findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock };
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    purchase: { groupBy: jest.Mock };
  };
  let activity: { record: jest.Mock };
  let service: CustomersService;

  beforeEach(() => {
    prisma = {
      customer: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      purchase: { groupBy: jest.fn() },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new CustomersService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
  });

  it('scopes dealer customer listings to owned dealers', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }, { id: 'dealer-2' }]);
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.customer.count.mockResolvedValue(0);
    prisma.purchase.groupBy.mockResolvedValue([]);

    await service.findAll(
      {},
      { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
    );

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1', 'dealer-2'] },
        }),
      }),
    );
  });

  it('scopes broker customer listings to the broker dealer', async () => {
    prisma.broker.findUnique.mockResolvedValue({ dealerId: 'dealer-1' });
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.customer.count.mockResolvedValue(0);
    prisma.purchase.groupBy.mockResolvedValue([]);

    await service.findAll({}, { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER });

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: 'dealer-1',
        }),
      }),
    );
  });

  it('scopes customer listings to the signed-in customer profile', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.customer.findMany.mockResolvedValue([]);
    prisma.customer.count.mockResolvedValue(0);
    prisma.purchase.groupBy.mockResolvedValue([]);

    await service.findAll(
      {},
      { id: 'customer-user-1', email: 'customer@test.com', role: Role.CUSTOMER },
    );

    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'customer-1',
          dealerId: 'dealer-1',
        }),
      }),
    );
  });
});
