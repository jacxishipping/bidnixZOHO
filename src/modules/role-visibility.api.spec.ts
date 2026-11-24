import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { Role } from '../common/enums/role.enum';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RbacGuard } from '../common/guards/rbac.guard';
import { PrismaService } from '../database/prisma.service';
import { ActivityService } from './activity/activity.service';
import { ActivityController } from './activity/activity.controller';
import { AnalyticsController } from './analytics/analytics.controller';
import { AnalyticsService } from './analytics/analytics.service';
import { InvoicesController } from './invoices/invoices.controller';
import { InvoicesService } from './invoices/invoices.service';
import { BidsController } from './bids/bids.controller';
import { BidsService } from './bids/bids.service';
import { PaymentsController } from './payments/payments.controller';
import { PaymentsService } from './payments/payments.service';
import { BrokersController } from './brokers/brokers.controller';
import { BrokersService } from './brokers/brokers.service';
import { CustomersController } from './customers/customers.controller';
import { CustomersService } from './customers/customers.service';
import { DealersController } from './dealers/dealers.controller';
import { DealersService } from './dealers/dealers.service';
import { LiveBiddingGateway } from './live-bidding/live-bidding.gateway';
import { NotificationsService } from './notifications/notifications.service';
import { PurchasesController } from './purchases/purchases.controller';
import { PurchasesService } from './purchases/purchases.service';
import { VehiclesController } from './vehicles/vehicles.controller';
import { VehiclesService } from './vehicles/vehicles.service';
import { CopartSessionService } from './auction-accounts/copart-session.service';
import { AccessResolutionService } from './access-resolution/access-resolution.service';

type PrismaMock = {
  $queryRaw: jest.Mock;
  dealer: { findMany: jest.Mock; count: jest.Mock };
  broker: { findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  customer: { findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock; findFirst: jest.Mock };
  purchase: { groupBy: jest.Mock; findMany: jest.Mock; count: jest.Mock; aggregate: jest.Mock };
  invoice: { findMany: jest.Mock; count: jest.Mock };
  payment: { findMany: jest.Mock; count: jest.Mock };
  auctionAccountAccessGrant: { findMany: jest.Mock };
  customerAccountPolicy: { findUnique: jest.Mock };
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
      dealer: {
        findMany: jest.fn().mockResolvedValue([{ id: 'dealer-1' }]),
        count: jest.fn().mockResolvedValue(1),
      },
      broker: {
        findUnique: jest.fn().mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      customer: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1', policy: null }),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue({ id: 'customer-1' }),
      },
      purchase: {
        groupBy: jest.fn().mockResolvedValue([]),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalCost: 0 }, _count: { _all: 0 } }),
      },
      invoice: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      payment: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      auctionAccountAccessGrant: {
        findMany: jest.fn().mockResolvedValue([{ auctionAccountId: 'account-1' }]),
      },
      customerAccountPolicy: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      activityEvent: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      vehicle: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      bid: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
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
        PurchasesController,
        InvoicesController,
        PaymentsController,
        VehiclesController,
        BidsController,
      ],
      providers: [
        AnalyticsService,
        ActivityService,
        DealersService,
        BrokersService,
        CustomersService,
        PurchasesService,
        InvoicesService,
        PaymentsService,
        VehiclesService,
        BidsService,
        AccessResolutionService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createBidStatusAlertForBrokerId: jest.fn() } },
        {
          provide: LiveBiddingGateway,
          useValue: { emitBidUpdate: jest.fn(), emitBidStatusChange: jest.fn() },
        },
        { provide: CopartSessionService, useValue: { searchPublicInventory: jest.fn() } },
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
    if (app) {
      await app.close();
    }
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
          AND: expect.arrayContaining([
            expect.objectContaining({ dealerId: { in: ['dealer-1'] } }),
          ]),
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
              OR: [{ purchase: { isNot: null } }, { status: 'won' }],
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

    const purchasesResponse = await fetch(`${baseUrl}/purchases?includeSummary=true`, { headers });
    expect(purchasesResponse.status).toBe(200);
    expect(prisma.purchase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
        }),
      }),
    );

    const invoicesResponse = await fetch(`${baseUrl}/invoices`, { headers });
    expect(invoicesResponse.status).toBe(200);
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
        }),
      }),
    );

    const paymentsResponse = await fetch(`${baseUrl}/payments`, { headers });
    expect(paymentsResponse.status).toBe(200);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1'] },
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
          AND: expect.arrayContaining([
            expect.objectContaining({
              OR: [{ brokerId: 'broker-7' }, { actorUserId: 'broker-user-7' }],
            }),
          ]),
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
              OR: [{ purchase: { isNot: null } }, { status: 'won' }],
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
            auctionAccountId: { in: ['account-1'] },
            dealerId: { in: ['dealer-1'] },
          },
        }),
      }),
    );

    const invoicesResponse = await fetch(`${baseUrl}/invoices`, { headers });
    expect(invoicesResponse.status).toBe(200);
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            { auctionAccountId: { in: ['account-1'] } },
            { vehicle: { is: { auctionAccountId: { in: ['account-1'] } } } },
          ]),
        }),
      }),
    );

    const paymentsResponse = await fetch(`${baseUrl}/payments`, { headers });
    expect(paymentsResponse.status).toBe(200);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          invoice: expect.objectContaining({
            OR: expect.arrayContaining([
              { auctionAccountId: { in: ['account-1'] } },
              { vehicle: { is: { auctionAccountId: { in: ['account-1'] } } } },
            ]),
          }),
        }),
      }),
    );
  });

  it('keeps customer list and bid pages scoped to the signed-in customer', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-9',
      dealerId: 'dealer-1',
      policy: null,
    });
    prisma.customer.findFirst.mockResolvedValue({ id: 'customer-9' });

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
            auctionAccountId: { in: ['account-1'] },
            dealerId: { in: ['dealer-1'] },
          },
        }),
      }),
    );

    const purchasesResponse = await fetch(`${baseUrl}/purchases/my`, { headers });
    expect(purchasesResponse.status).toBe(200);
    expect(prisma.purchase.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'customer-9',
          auctionAccountId: { in: ['account-1'] },
        }),
      }),
    );

    const invoicesResponse = await fetch(`${baseUrl}/invoices/my`, { headers });
    expect(invoicesResponse.status).toBe(200);
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'customer-9',
          OR: expect.arrayContaining([
            { auctionAccountId: { in: ['account-1'] } },
            { vehicle: { is: { auctionAccountId: { in: ['account-1'] } } } },
          ]),
        }),
      }),
    );

    const paymentsResponse = await fetch(`${baseUrl}/payments/my`, { headers });
    expect(paymentsResponse.status).toBe(200);
    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          customerId: 'customer-9',
          invoice: expect.objectContaining({
            OR: expect.arrayContaining([
              { auctionAccountId: { in: ['account-1'] } },
              { vehicle: { is: { auctionAccountId: { in: ['account-1'] } } } },
            ]),
          }),
        }),
      }),
    );
  });

  it('lets admin query the core visibility endpoints without role-based dealer or account scoping', async () => {
    const headers = {
      'x-test-role': Role.ADMIN,
      'x-test-user-id': 'admin-1',
    };

    const purchasesResponse = await fetch(`${baseUrl}/purchases?includeSummary=true`, { headers });
    expect(purchasesResponse.status).toBe(200);
    const purchaseWhere = prisma.purchase.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(purchaseWhere.dealerId).toBeUndefined();
    expect(purchaseWhere.auctionAccountId).toBeUndefined();

    const invoicesResponse = await fetch(`${baseUrl}/invoices`, { headers });
    expect(invoicesResponse.status).toBe(200);
    const invoiceWhere = prisma.invoice.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(invoiceWhere.dealerId).toBeUndefined();
    expect(invoiceWhere.OR).toBeUndefined();

    const paymentsResponse = await fetch(`${baseUrl}/payments`, { headers });
    expect(paymentsResponse.status).toBe(200);
    const paymentWhere = prisma.payment.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(paymentWhere.dealerId).toBeUndefined();
    expect(paymentWhere.invoice).toBeUndefined();
  }, 15_000);
});
