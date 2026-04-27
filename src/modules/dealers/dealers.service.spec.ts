import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { DealersService } from './dealers.service';

describe('DealersService', () => {
  let prisma: {
    dealer: { findMany: jest.Mock; count: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
  };
  let service: DealersService;

  beforeEach(() => {
    prisma = {
      dealer: { findMany: jest.fn(), count: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
    };

    service = new DealersService(prisma as unknown as PrismaService, { record: jest.fn() } as never);
  });

  it('scopes dealer listings to the signed-in dealer owner', async () => {
    prisma.dealer.findMany.mockResolvedValue([]);
    prisma.dealer.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'dealer-owner-1', email: 'dealer@example.com', role: Role.DEALER });

    expect(prisma.dealer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ownerId: 'dealer-owner-1' }),
      }),
    );
  });

  it('scopes broker listings of dealers to the assigned dealer only', async () => {
    prisma.broker.findUnique.mockResolvedValue({ dealerId: 'dealer-1' });
    prisma.dealer.findMany.mockResolvedValue([]);
    prisma.dealer.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'broker-user-1', email: 'broker@example.com', role: Role.BROKER });

    expect(prisma.dealer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'dealer-1' }),
      }),
    );
  });
});