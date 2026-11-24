import { BadRequestException, MethodNotAllowedException, NotFoundException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { PurchasesService } from './purchases.service';

describe('PurchasesService', () => {
  let prisma: {
    vehicle: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    dealer: { findUnique: jest.Mock };
    auctionAccount: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    invoice: { create: jest.Mock };
    $transaction: jest.Mock;
    purchase: {
      findUnique: jest.Mock;
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      aggregate: jest.Mock;
    };
  };
  let service: PurchasesService;
  let activity: { record: jest.Mock };

  const dealer1 = 'dealer-1';

  beforeEach(() => {
    prisma = {
      vehicle: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      dealer: { findUnique: jest.fn() },
      auctionAccount: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      invoice: { create: jest.fn() },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
      purchase: {
        findUnique: jest.fn(),
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        aggregate: jest.fn(),
      },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new PurchasesService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
  });

  describe('create', () => {
    const dto = {
      vehicleId: 'vehicle-1',
      customerId: 'customer-1',
      dealerId: dealer1,
      finalPrice: 10000,
      fees: 500,
    };

    it('throws when vehicle does not exist', async () => {
      prisma.vehicle.findUnique.mockResolvedValue(null);
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.dealer.findUnique.mockResolvedValue({ id: dealer1 });
      prisma.purchase.findUnique.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('throws when purchase already exists for vehicle', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: dealer1 });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.dealer.findUnique.mockResolvedValue({ id: dealer1 });
      prisma.purchase.findUnique.mockResolvedValue({ id: 'existing-purchase' });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('throws when vehicle and customer belong to different dealers', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: 'dealer-2' });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.dealer.findUnique.mockResolvedValue({ id: dealer1 });
      prisma.purchase.findUnique.mockResolvedValue(null);

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('creates purchase with computed totalCost', async () => {
      prisma.vehicle.findUnique.mockResolvedValue({
        id: 'vehicle-1',
        dealerId: dealer1,
        auctionAccountId: 'account-1',
      });
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: dealer1 });
      prisma.dealer.findUnique.mockResolvedValue({ id: dealer1 });
      prisma.auctionAccount.findUnique.mockResolvedValue({ id: 'account-1', dealerId: dealer1 });
      prisma.purchase.findUnique.mockResolvedValue(null);

      const created = {
        id: 'purchase-1',
        vehicleId: 'vehicle-1',
        auctionAccountId: 'account-1',
        customerId: 'customer-1',
        dealerId: dealer1,
        finalPrice: new Decimal(10000),
        fees: new Decimal(500),
        totalCost: new Decimal(10500),
        createdAt: new Date(),
      };
      prisma.purchase.create.mockResolvedValue(created);
      prisma.invoice.create.mockResolvedValue({ id: 'invoice-1' });

      const result = await service.create(dto);

      expect(result.id).toBe('purchase-1');
      expect(prisma.purchase.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            auctionAccountId: 'account-1',
            totalCost: expect.anything(),
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when purchase does not exist', async () => {
      prisma.purchase.findUnique.mockResolvedValue(null);

      await expect(service.findOne('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('returns purchase when found', async () => {
      const purchase = { id: 'purchase-1' };
      prisma.purchase.findUnique.mockResolvedValue(purchase);

      const result = await service.findOne('purchase-1');
      expect(result.id).toBe('purchase-1');
    });
  });

  describe('update', () => {
    it('throws MethodNotAllowedException', () => {
      expect(() => service.update('purchase-1')).toThrow(MethodNotAllowedException);
    });
  });

  describe('remove', () => {
    it('throws MethodNotAllowedException', () => {
      expect(() => service.remove('purchase-1')).toThrow(MethodNotAllowedException);
    });
  });
});
