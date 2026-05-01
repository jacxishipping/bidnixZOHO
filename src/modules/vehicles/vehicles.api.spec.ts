import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { Role } from '../../common/enums/role.enum';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

type PrismaMock = {
  dealer: { findMany: jest.Mock };
  broker: { findUnique: jest.Mock };
  customer: { findUnique: jest.Mock };
  auctionAccountAccessGrant: { findMany: jest.Mock };
  vehicle: { findMany: jest.Mock; count: jest.Mock };
};

type VehiclesResponse = {
  data: Array<{ id: string; lotNumber: string; brokerId: string; dealerId: string; status: string }>;
  total: number;
  limit: number;
  offset: number;
};

const createVehicleRecord = (overrides: Partial<VehiclesResponse['data'][number]> = {}) => ({
  id: 'vehicle-1',
  lotNumber: 'LOT-100',
  brokerId: 'broker-1',
  dealerId: 'dealer-1',
  status: 'won',
  platform: 'copart',
  customerId: 'customer-1',
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe('Vehicles API', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      dealer: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      vehicle: { findMany: jest.fn(), count: jest.fn() },
    };

    const jwtGuard = {
      canActivate: (context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest();
        const roleHeader = request.headers['x-test-role'];
        const userIdHeader = request.headers['x-test-user-id'];
        const role = (Array.isArray(roleHeader) ? roleHeader[0] : roleHeader) as Role | undefined;
        const userId = (Array.isArray(userIdHeader) ? userIdHeader[0] : userIdHeader) ?? 'user-1';

        request.user = {
          id: userId,
          email: `${userId}@example.com`,
          role: role ?? Role.ADMIN,
        };

        return true;
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [VehiclesController],
      providers: [
        VehiclesService,
        { provide: PrismaService, useValue: prisma },
        { provide: CopartSessionService, useValue: { searchPublicInventory: jest.fn() } },
        { provide: ActivityService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(jwtGuard)
      .overrideGuard(RbacGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns only dealer-owned purchased inventory through GET /vehicles', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.vehicle.findMany.mockResolvedValue([createVehicleRecord()]);
    prisma.vehicle.count.mockResolvedValue(1);

    const response = await fetch(`${baseUrl}/vehicles`, {
      headers: {
        'x-test-role': Role.DEALER,
        'x-test-user-id': 'dealer-owner-1',
      },
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as VehiclesResponse;

    expect(body.total).toBe(1);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].dealerId).toBe('dealer-1');
    expect(prisma.dealer.findMany).toHaveBeenCalledWith({
      where: { ownerId: 'dealer-owner-1' },
      select: { id: true },
    });
    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
          AND: expect.arrayContaining([
            {
              OR: [
                { purchase: { isNot: null } },
                { status: 'won' },
              ],
            },
          ]),
        }),
      }),
    );
  });

  it('returns only broker-owned purchased inventory through GET /vehicles', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-7', dealerId: 'dealer-1' });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);
    prisma.vehicle.findMany.mockResolvedValue([createVehicleRecord({ id: 'vehicle-7', brokerId: 'broker-7' })]);
    prisma.vehicle.count.mockResolvedValue(1);

    const response = await fetch(`${baseUrl}/vehicles`, {
      headers: {
        'x-test-role': Role.BROKER,
        'x-test-user-id': 'broker-user-7',
      },
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as VehiclesResponse;

    expect(body.total).toBe(1);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].brokerId).toBe('broker-7');
    expect(prisma.broker.findUnique).toHaveBeenCalledWith({
      where: { userId: 'broker-user-7' },
      select: { id: true, dealerId: true },
    });
    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          brokerId: 'broker-7',
          AND: expect.arrayContaining([
            {
              OR: [
                { purchase: { isNot: null } },
                { status: 'won' },
              ],
            },
          ]),
        }),
      }),
    );
  });
});