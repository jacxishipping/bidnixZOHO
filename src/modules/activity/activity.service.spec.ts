import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { ActivityService } from './activity.service';

describe('ActivityService', () => {
  let prisma: {
    dealer: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    activityEvent: { findMany: jest.Mock; count: jest.Mock };
  };
  let service: ActivityService;

  beforeEach(() => {
    prisma = {
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      activityEvent: { findMany: jest.fn(), count: jest.fn() },
    };

    service = new ActivityService(prisma as unknown as PrismaService);
  });

  it('scopes dealer activity to dealers owned by the actor', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }, { id: 'dealer-2' }]);
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER });

    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1', 'dealer-2'] },
        }),
      }),
    );
  });

  it('scopes broker activity to the broker profile tied to the actor', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.activityEvent.findMany.mockResolvedValue([]);
    prisma.activityEvent.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'broker-user-1', email: 'broker@example.com', role: Role.BROKER });

    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
          brokerId: 'broker-1',
        }),
      }),
    );
  });

  it('returns no activity when a dealer has no owned dealers', async () => {
    prisma.dealer.findMany.mockResolvedValue([]);

    const result = await service.findAll({}, { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER });

    expect(result).toEqual({ data: [], total: 0, limit: 10, offset: 0 });
    expect(prisma.activityEvent.findMany).not.toHaveBeenCalled();
  });
});