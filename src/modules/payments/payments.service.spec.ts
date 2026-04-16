import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { PaymentsService } from './payments.service';

describe('PaymentsService', () => {
  let prisma: {
    invoice: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    customer: { findUnique: jest.Mock; findFirst: jest.Mock };
    payment: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
  };
  let activity: { record: jest.Mock };
  let service: PaymentsService;

  beforeEach(() => {
    prisma = {
      invoice: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      customer: { findUnique: jest.fn(), findFirst: jest.fn() },
      payment: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new PaymentsService(prisma as unknown as PrismaService, activity as unknown as ActivityService);
  });

  it('creates a payment and records activity', async () => {
    prisma.invoice.findUnique.mockResolvedValue({ id: 'invoice-1', dealerId: 'dealer-1', customerId: 'customer-1', auctionAccountId: 'account-1' });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.payment.create.mockResolvedValue({
      id: 'payment-1',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(2500),
      status: PaymentStatus.posted,
      method: 'wire',
      reference: 'REF-1',
      invoice: { id: 'invoice-1', total: new Decimal(2500), status: 'issued', auctionAccountId: 'account-1', vehicle: { auctionAccountId: 'account-1' } },
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
    });

    const result = await service.create({
      dealerId: 'dealer-1',
      invoiceId: 'invoice-1',
      customerId: 'customer-1',
      amount: 2500,
      status: PaymentStatus.posted,
      method: 'wire',
    });

    expect(result.id).toBe('payment-1');
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({
      type: 'payment_recorded',
      invoiceId: 'invoice-1',
    }));
  });

  it('rejects payments for invoices from another dealer', async () => {
    prisma.invoice.findUnique.mockResolvedValue({ id: 'invoice-1', dealerId: 'dealer-2', customerId: null });

    await expect(service.create({ dealerId: 'dealer-1', invoiceId: 'invoice-1', amount: 200 })).rejects.toThrow(BadRequestException);
  });

  it('throws when payment is not found', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });

  it('hides payments outside the customer grant scope', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([{ auctionAccountId: 'account-1' }]);
    prisma.payment.findUnique.mockResolvedValue({
      id: 'payment-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(2500),
      status: PaymentStatus.posted,
      invoice: { id: 'invoice-1', total: new Decimal(2500), status: 'issued', auctionAccountId: 'account-2', vehicle: { auctionAccountId: 'account-2' } },
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
    });

    await expect(service.findOne('payment-1', { id: 'user-1', email: 'customer@example.com', role: 'customer' as never })).rejects.toThrow(NotFoundException);
  });
});