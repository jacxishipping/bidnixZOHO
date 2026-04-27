import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { Role } from '../common/enums/role.enum';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { PrismaService } from '../database/prisma.service';
import { ActivityController } from './activity/activity.controller';
import { ActivityService } from './activity/activity.service';
import { AnalyticsController } from './analytics/analytics.controller';
import { AnalyticsService } from './analytics/analytics.service';
import { BidsController } from './bids/bids.controller';
import { BidsService } from './bids/bids.service';
import { BrokersController } from './brokers/brokers.controller';
import { BrokersService } from './brokers/brokers.service';
import { CustomersController } from './customers/customers.controller';
import { CustomersService } from './customers/customers.service';
import { DealersController } from './dealers/dealers.controller';
import { DealersService } from './dealers/dealers.service';
import { LiveBiddingGateway } from './live-bidding/live-bidding.gateway';
import { NotificationsService } from './notifications/notifications.service';
import { VehiclesController } from './vehicles/vehicles.controller';
import { VehiclesService } from './vehicles/vehicles.service';

type PrismaMock = {
  $queryRaw: jest.Mock;
  dealer: { findMany: jest.Mock; count: jest.Mock };
  broker: { findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  customer: { findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  purchase: { groupBy: jest.Mock };
  auctionAccountAccessGrant: { findMany: jest.Mock };
  activityEvent: { findMany: jest.Mock; count: jest.Mock };
  vehicle: { findMany: jest.Mock; count: jest.Mock };
  bid: { findMany: jest.Mock; count: jest.Mock; groupBy: jest.Mock };
};

describe('Role visibility API sweep', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      dealer: { findMany: jest.fn().mockResolvedValue([{ id: 'dealer-1' }]), count: jest.fn().mockResolvedValue(1) },
      broker: {
        findUnique: jest.fn().mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1', policy: null }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      purchase: { groupBy: jest.fn().mockResolvedValue([]) },
      auctionAccountAccessGrant: { findMany: jest.fn().mockResolvedValue([{ auctionAccountId: 'account-1' }]) },
      activityEvent: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      vehicle: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      bid: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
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
      controllers: [
        AnalyticsController,
        ActivityController,
        DealersController,
        BrokersController,
        CustomersController,
        VehiclesController,
        BidsController,
      ],
      providers: [
        AnalyticsService,
        ActivityService,
        DealersService,
        BrokersService,
        CustomersService,
        VehiclesService,
        BidsService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createBidStatusAlertForBrokerId: jest.fn() } },
        { provide: LiveBiddingGateway, useValue: { emitBidUpdate: jest.fn(), emitBidStatusChange: jest.fn() } },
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

  it('keeps the main dealer pages scoped to owned dealer data', async () => {
    const headers = {
      'x-test-role': Role.DEALER,
      'x-test-user-id': 'dealer-owner-1',
    };

    const analyticsResponse = await fetch(`${baseUrl}/analytics/dashboard`, { headers });
    expect(analyticsResponse.status).toBe(200);
    expect((await analyticsResponse.json()) as { overview: { totalDealers: number } }).toEqual(
      expect.objectContaining({
        overview: expect.objectContaining({ totalDealers: 1 }),
      }),
    );

    const activityResponse = await fetch(`${baseUrl}/activity`, { headers });
    expect(activityResponse.status).toBe(200);
    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
        }),
      }),
    );

    const dealersResponse = await fetch(`${baseUrl}/dealers`, { headers });
    expect(dealersResponse.status).toBe(200);
    expect(prisma.dealer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ownerId: 'dealer-owner-1' }),
      }),
    );

    const brokersResponse = await fetch(`${baseUrl}/brokers`, { headers });
    expect(brokersResponse.status).toBe(200);
    expect(prisma.broker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
        }),
      }),
    );

    const customersResponse = await fetch(`${baseUrl}/customers`, { headers });
    expect(customersResponse.status).toBe(200);
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
        }),
      }),
    );

    const vehiclesResponse = await fetch(`${baseUrl}/vehicles`, { headers });
    expect(vehiclesResponse.status).toBe(200);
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

    const bidsResponse = await fetch(`${baseUrl}/bids`, { headers });
    expect(bidsResponse.status).toBe(200);
    expect(prisma.bid.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          vehicle: {
            dealerId: { in: ['dealer-1'] },
          },
        }),
      }),
    );
  });

  it('keeps the main broker pages scoped to the assigned dealer and broker identity', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-7', dealerId: 'dealer-1' });

    const headers = {
      'x-test-role': Role.BROKER,
      'x-test-user-id': 'broker-user-7',
    };

    const analyticsResponse = await fetch(`${baseUrl}/analytics/dashboard`, { headers });
    expect(analyticsResponse.status).toBe(200);
    expect((await analyticsResponse.json()) as { overview: { totalDealers: number } }).toEqual(
      expect.objectContaining({
        overview: expect.objectContaining({ totalDealers: 1 }),
      }),
    );

    const activityResponse = await fetch(`${baseUrl}/activity`, { headers });
    expect(activityResponse.status).toBe(200);
    expect(prisma.activityEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
          brokerId: 'broker-7',
        }),
      }),
    );

    const dealersResponse = await fetch(`${baseUrl}/dealers`, { headers });
    expect(dealersResponse.status).toBe(200);
    expect(prisma.dealer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'dealer-1' }),
      }),
    );

    const brokersResponse = await fetch(`${baseUrl}/brokers`, { headers });
    expect(brokersResponse.status).toBe(200);
    expect(prisma.broker.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dealerId: 'dealer-1' }),
      }),
    );

    const customersResponse = await fetch(`${baseUrl}/customers`, { headers });
    expect(customersResponse.status).toBe(200);
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ dealerId: 'dealer-1' }),
      }),
    );

    const vehiclesResponse = await fetch(`${baseUrl}/vehicles`, { headers });
    expect(vehiclesResponse.status).toBe(200);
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

    const bidsResponse = await fetch(`${baseUrl}/bids`, { headers });
    expect(bidsResponse.status).toBe(200);
    expect(prisma.bid.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          brokerId: 'broker-7',
          vehicle: {
            dealerId: { in: ['dealer-1'] },
          },
        }),
      }),
    );
  });

  it('keeps customer list and bid pages scoped to the signed-in customer', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-9', dealerId: 'dealer-1', policy: null });

    const headers = {
      'x-test-role': Role.CUSTOMER,
      'x-test-user-id': 'customer-user-9',
    };

    const customersResponse = await fetch(`${baseUrl}/customers`, { headers });
    expect(customersResponse.status).toBe(200);
    expect(prisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'customer-9',
          dealerId: 'dealer-1',
        }),
      }),
    );

    const bidsResponse = await fetch(`${baseUrl}/bids`, { headers });
    expect(bidsResponse.status).toBe(200);
    expect(prisma.bid.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'customer-9',
          vehicle: {
            dealerId: { in: ['dealer-1'] },
          },
        }),
      }),
    );
  });
});
