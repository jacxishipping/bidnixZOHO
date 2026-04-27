import { ForbiddenException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';

import { VehiclesService } from './vehicles.service';

describe('VehiclesService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock; findFirst: jest.Mock };
    broker: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    vehicle: { findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock };
    dealer: { findUnique: jest.Mock; findMany: jest.Mock };
  };
  let service: VehiclesService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn(), findFirst: jest.fn() },
      broker: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      vehicle: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
      dealer: { findUnique: jest.fn(), findMany: jest.fn() },
    };

    service = new VehiclesService(prisma as unknown as PrismaService);
  });

  it('returns no vehicles for customers without an active account grant', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeMaxBid: true,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);

    const result = await service.findAll({ dealerId: 'dealer-1' }, { id: 'user-1', email: 'a@example.com', role: Role.CUSTOMER });

    expect(result.total).toBe(0);
    expect(result.data).toEqual([]);
  });

  it('scopes dealer vehicle listings to the owned dealers and won purchases by default', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }, { id: 'dealer-2' }]);
    prisma.vehicle.findMany.mockResolvedValue([]);
    prisma.vehicle.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER });

    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1', 'dealer-2'] },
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

  it('scopes broker vehicle listings to the broker vehicle records and won purchases by default', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.vehicle.findMany.mockResolvedValue([]);
    prisma.vehicle.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER });

    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          brokerId: 'broker-1',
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

  it('masks customer-restricted fields on detailed vehicle payloads', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: false,
        canSeeSellerName: false,
        canSeeMaxBid: false,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([{ auctionAccountId: 'account-1' }]);
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      saleTitle: 'Premium Lot',
      sellerName: 'Secret Seller',
      sellerHighlights: ['Fleet'],
      bids: [{ id: 'bid-1', amount: new Decimal(5000), status: 'submitted', createdAt: new Date() }],
    });

    const result = await service.findOneDetailed('vehicle-1', { id: 'user-1', email: 'a@example.com', role: Role.CUSTOMER });

    expect(result.saleTitle).toBeNull();
    expect(result.sellerName).toBeNull();
    expect(result.sellerHighlights).toEqual([]);
    expect(result.bids).toEqual([]);
  });

  it('includes purchase pricing details on detailed vehicle payloads', async () => {
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      auctionAccountId: 'account-1',
      purchase: {
        id: 'purchase-1',
        finalPrice: new Decimal(12000),
        fees: new Decimal(850),
        totalCost: new Decimal(12850),
        createdAt: new Date('2024-01-15T00:00:00.000Z'),
        invoice: {
          id: 'invoice-1',
          externalInvoiceNo: 'INV-100',
          status: 'partially_paid',
          subtotal: new Decimal(12000),
          fees: new Decimal(850),
          total: new Decimal(12850),
          dueAt: new Date('2024-01-20T00:00:00.000Z'),
          issuedAt: new Date('2024-01-16T00:00:00.000Z'),
          paidAt: null,
          payments: [
            { amount: new Decimal(5000) },
            { amount: new Decimal(2850) },
          ],
        },
      },
      bids: [],
    });

    const result = await service.findOneDetailed('vehicle-1', { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.ADMIN });

    expect(result.purchase).toEqual(
      expect.objectContaining({
        id: 'purchase-1',
        finalPrice: expect.any(Decimal),
        fees: expect.any(Decimal),
        totalCost: expect.any(Decimal),
        invoice: expect.objectContaining({
          id: 'invoice-1',
          amountPaid: 7850,
          balanceDue: 5000,
          paymentsCount: 2,
        }),
      }),
    );
  });

  it('throws when a customer without a grant opens a detailed vehicle view', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeMaxBid: true,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: 'dealer-1', auctionAccountId: 'account-1', bids: [] });

    await expect(service.findOneDetailed('vehicle-1', { id: 'user-1', email: 'a@example.com', role: Role.CUSTOMER })).rejects.toThrow(ForbiddenException);
  });

  it('throws when a broker opens another broker vehicle detail', async () => {
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-2',
      auctionAccountId: 'account-1',
      bids: [],
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    await expect(service.findOneDetailed('vehicle-1', { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER })).rejects.toThrow(ForbiddenException);
  });
});