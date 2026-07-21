import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { BrokersService } from './brokers.service';

describe('BrokersService', () => {
  let prisma: {
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock };
    customer: { findUnique: jest.Mock };
    bid: { groupBy: jest.Mock };
  };
  let service: BrokersService;

  beforeEach(() => {
    prisma = {
      dealer: { findMany: jest.fn() },
      broker: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      customer: { findUnique: jest.fn() },
      bid: { groupBy: jest.fn() },
    };

    service = new BrokersService(
      prisma as unknown as PrismaService,
      { record: jest.fn() } as never,
    );
  });

  it('scopes broker listings to dealerships owned by the signed-in dealer', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }, { id: 'dealer-2' }]);
    prisma.broker.findMany.mockResolvedValue([]);
    prisma.broker.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(prisma.broker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1', 'dealer-2'] },
        }),
      }),
    );
  });

  it('scopes broker user listings to the assigned dealer only', async () => {
    prisma.broker.findUnique.mockResolvedValue({ dealerId: 'dealer-7' });
    prisma.broker.findMany.mockResolvedValue([]);
    prisma.broker.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'broker-user-7', email: 'broker@example.com', role: Role.BROKER },
    );

    expect(prisma.broker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dealerId: 'dealer-7' }),
      }),
    );
  });

  it('scopes direct broker lookups to dealerships owned by the signed-in dealer', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.broker.findFirst.mockResolvedValue(null);

    await expect(
      service.findOne('broker-outside-scope', {
        id: 'dealer-owner-1',
        email: 'dealer@example.com',
        role: Role.DEALER,
      }),
    ).rejects.toThrow('Broker not found');

    expect(prisma.broker.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'broker-outside-scope',
          dealerId: { in: ['dealer-1'] },
        },
      }),
    );
  });
});
