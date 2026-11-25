import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';

import { PaymentsService } from './payments.service';

describe('PaymentsService', () => {
  let prisma: {
    invoice: { findUnique: jest.Mock; update: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    customer: { findUnique: jest.Mock; findFirst: jest.Mock };
    payment: {
      create: jest.Mock;
      update: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      aggregate: jest.Mock;
    };
    broker: { findUnique: jest.Mock };
    auctionAccount: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let activity: { record: jest.Mock };
  let service: PaymentsService;

  beforeEach(() => {
    prisma = {
      invoice: { findUnique: jest.fn(), update: jest.fn().mockResolvedValue({}) },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      customer: { findUnique: jest.fn(), findFirst: jest.fn() },
      payment: {
        create: jest.fn(),
        update: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
      },
      broker: { findUnique: jest.fn() },
      auctionAccount: { findUnique: jest.fn() },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    service = new PaymentsService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
    );
  });

  it('creates a payment and records activity', async () => {
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      auctionAccountId: 'account-1',
    });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });
    prisma.payment.create.mockResolvedValue({
      id: 'payment-1',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(2500),
      status: PaymentStatus.posted,
      method: 'wire',
      reference: 'REF-1',
      invoice: {
        id: 'invoice-1',
        total: new Decimal(2500),
        status: 'issued',
        auctionAccountId: 'account-1',
        vehicle: { auctionAccountId: 'account-1' },
      },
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
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'payment_recorded',
        invoiceId: 'invoice-1',
      }),
    );
  });

  it('rejects payments for invoices from another dealer', async () => {
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-2',
      customerId: null,
    });

    await expect(
      service.create({ dealerId: 'dealer-1', invoiceId: 'invoice-1', amount: 200 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when payment is not found', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });

  it('hides payments outside the customer grant scope', async () => {
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
      { auctionAccountId: 'account-1' },
    ]);
    prisma.payment.findUnique.mockResolvedValue({
      id: 'payment-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(2500),
      status: PaymentStatus.posted,
      invoice: {
        id: 'invoice-1',
        total: new Decimal(2500),
        status: 'issued',
        auctionAccountId: 'account-2',
        vehicle: { auctionAccountId: 'account-2' },
      },
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
    });

    await expect(
      service.findOne('payment-1', {
        id: 'user-1',
        email: 'customer@example.com',
        role: 'customer' as never,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('reconciles invoice to paid when posted payments cover total', async () => {
    const invoiceTotal = new Decimal(5000);
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      customerId: null,
      auctionAccountId: 'account-1',
    });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal(5000) } });
    prisma.payment.create.mockResolvedValue({
      id: 'payment-2',
      dealerId: 'dealer-1',
      customerId: null,
      invoiceId: 'invoice-1',
      amount: new Decimal(5000),
      status: PaymentStatus.posted,
      method: 'wire',
      reference: null,
      invoice: {
        id: 'invoice-1',
        total: invoiceTotal,
        status: 'issued',
        auctionAccountId: 'account-1',
        vehicle: null,
      },
      customer: null,
    });

    await service.create({
      dealerId: 'dealer-1',
      invoiceId: 'invoice-1',
      amount: 5000,
      status: PaymentStatus.posted,
    });
    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'invoice-1' },
        data: expect.objectContaining({ status: 'paid' }),
      }),
    );
  });

  it('reconciles invoice to partially_paid when posted payments are partial', async () => {
    const invoiceTotal = new Decimal(5000);
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      customerId: null,
      auctionAccountId: 'account-1',
    });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal(2000) } });
    prisma.payment.create.mockResolvedValue({
      id: 'payment-3',
      dealerId: 'dealer-1',
      customerId: null,
      invoiceId: 'invoice-1',
      amount: new Decimal(2000),
      status: PaymentStatus.posted,
      method: 'check',
      reference: null,
      invoice: {
        id: 'invoice-1',
        total: invoiceTotal,
        status: 'issued',
        auctionAccountId: 'account-1',
        vehicle: null,
      },
      customer: null,
    });

    await service.create({
      dealerId: 'dealer-1',
      invoiceId: 'invoice-1',
      amount: 2000,
      status: PaymentStatus.posted,
    });
    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'invoice-1' },
        data: expect.objectContaining({ status: 'partially_paid' }),
      }),
    );
  });

  it('rejects payments against cancelled or already paid invoices', async () => {
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      status: 'cancelled',
      customerId: null,
      auctionAccountId: 'account-1',
    });

    await expect(
      service.create({ dealerId: 'dealer-1', invoiceId: 'invoice-1', amount: 500 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('reopens a paid invoice to issued when its posted payment is reversed', async () => {
    const existingPayment = {
      id: 'payment-1',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(5000),
      status: PaymentStatus.posted,
      method: 'wire',
      reference: 'REF-1',
      invoice: {
        id: 'invoice-1',
        total: new Decimal(5000),
        status: 'paid',
        auctionAccountId: 'account-1',
        vehicle: null,
      },
      customer: null,
    };

    prisma.payment.findUnique.mockResolvedValue(existingPayment);
    prisma.payment.update.mockResolvedValue({
      ...existingPayment,
      status: PaymentStatus.reversed,
    });
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      total: new Decimal(5000),
      status: 'paid',
      dueAt: new Date(Date.now() + 86_400_000),
      paidAt: new Date(),
    });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });

    const result = await service.updateStatus('payment-1', {
      status: PaymentStatus.reversed,
      reason: 'Wire returned',
    });

    expect(result.status).toBe(PaymentStatus.reversed);
    expect(prisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'invoice-1' },
      data: { status: 'issued', paidAt: null },
    });
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          previousStatus: PaymentStatus.posted,
          newStatus: PaymentStatus.reversed,
          reason: 'Wire returned',
        }),
      }),
    );
  });

  it('reopens a paid invoice to partially_paid when partial posted payments remain after reversal', async () => {
    const existingPayment = {
      id: 'payment-2',
      dealerId: 'dealer-1',
      customerId: 'customer-1',
      invoiceId: 'invoice-1',
      amount: new Decimal(3000),
      status: PaymentStatus.posted,
      method: 'wire',
      reference: 'REF-2',
      invoice: {
        id: 'invoice-1',
        total: new Decimal(5000),
        status: 'paid',
        auctionAccountId: 'account-1',
        vehicle: null,
      },
      customer: null,
    };

    prisma.payment.findUnique.mockResolvedValue(existingPayment);
    prisma.payment.update.mockResolvedValue({
      ...existingPayment,
      status: PaymentStatus.reversed,
    });
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      total: new Decimal(5000),
      status: 'paid',
      dueAt: null,
      paidAt: new Date(),
    });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: new Decimal(2000) } });

    await service.updateStatus('payment-2', { status: PaymentStatus.reversed });

    expect(prisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'invoice-1' },
      data: { status: 'partially_paid', paidAt: null },
    });
  });

  it('reopens a past-due paid invoice to overdue when all posted payments are reversed', async () => {
    const existingPayment = {
      id: 'payment-3',
      dealerId: 'dealer-1',
      customerId: null,
      invoiceId: 'invoice-1',
      amount: new Decimal(5000),
      status: PaymentStatus.posted,
      method: 'ach',
      reference: 'REF-3',
      invoice: {
        id: 'invoice-1',
        total: new Decimal(5000),
        status: 'paid',
        auctionAccountId: 'account-1',
        vehicle: null,
      },
      customer: null,
    };

    prisma.payment.findUnique.mockResolvedValue(existingPayment);
    prisma.payment.update.mockResolvedValue({
      ...existingPayment,
      status: PaymentStatus.reversed,
    });
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      total: new Decimal(5000),
      status: 'paid',
      dueAt: new Date(Date.now() - 86_400_000),
      paidAt: new Date(),
    });
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });

    await service.updateStatus('payment-3', { status: PaymentStatus.reversed });

    expect(prisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'invoice-1' },
      data: { status: 'overdue', paidAt: null },
    });
  });
});
