import { BadRequestException, NotFoundException } from '@nestjs/common';
import { InvoiceStatus } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';

import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';

import { InvoicesService } from './invoices.service';

describe('InvoicesService', () => {
  let prisma: {
    dealer: { findUnique: jest.Mock };
    auctionAccount: { findUnique: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock; findFirst: jest.Mock };
    vehicle: { findUnique: jest.Mock };
    purchase: { findUnique: jest.Mock };
    invoice: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let activity: { record: jest.Mock };
  let notifications: { createAlert: jest.Mock };
  let service: InvoicesService;

  beforeEach(() => {
    prisma = {
      dealer: { findUnique: jest.fn() },
      auctionAccount: { findUnique: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn(), findFirst: jest.fn() },
      vehicle: { findUnique: jest.fn() },
      purchase: { findUnique: jest.fn() },
      invoice: {
        create: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    activity = {
      record: jest.fn().mockResolvedValue(undefined),
    };
    notifications = { createAlert: jest.fn().mockResolvedValue(undefined) };

    service = new InvoicesService(
      prisma as unknown as PrismaService,
      activity as unknown as ActivityService,
      notifications as unknown as NotificationsService,
    );
  });

  it('creates an invoice and records activity', async () => {
    prisma.dealer.findUnique.mockResolvedValue({ id: 'dealer-1' });
    prisma.auctionAccount.findUnique.mockResolvedValue({ id: 'account-1', dealerId: 'dealer-1' });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1', dealerId: 'dealer-1' });
    prisma.vehicle.findUnique.mockResolvedValue({ id: 'vehicle-1', dealerId: 'dealer-1' });
    prisma.purchase.findUnique.mockResolvedValue(null);
    prisma.invoice.create.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      vehicleId: 'vehicle-1',
      auctionAccountId: 'account-1',
      total: new Decimal(12500),
      status: InvoiceStatus.draft,
      externalInvoiceNo: 'INV-1',
      auctionAccount: { id: 'account-1', platform: 'copart' },
      broker: { id: 'broker-1', user: { name: 'Broker One' } },
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
      purchase: null,
      vehicle: { id: 'vehicle-1', lotNumber: 'LOT123', auctionAccountId: 'account-1' },
    });

    const result = await service.create({
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      vehicleId: 'vehicle-1',
      externalInvoiceNo: 'INV-1',
      total: 12500,
    });

    expect(result.id).toBe('invoice-1');
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice_created',
        invoiceId: 'invoice-1',
      }),
    );
  });

  it('rejects cross-dealer account relationships', async () => {
    prisma.dealer.findUnique.mockResolvedValue({ id: 'dealer-1' });
    prisma.auctionAccount.findUnique.mockResolvedValue({ id: 'account-1', dealerId: 'dealer-2' });
    prisma.broker.findUnique.mockResolvedValue(null);
    prisma.customer.findUnique.mockResolvedValue(null);
    prisma.vehicle.findUnique.mockResolvedValue(null);
    prisma.purchase.findUnique.mockResolvedValue(null);

    await expect(
      service.create({ dealerId: 'dealer-1', auctionAccountId: 'account-1', total: 1000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws when invoice is not found', async () => {
    prisma.invoice.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toThrow(NotFoundException);
  });

  it('masks fee fields when a customer policy hides exact fees', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: { canSeeExactFees: false },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
      { auctionAccountId: 'account-1' },
    ]);
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      subtotal: new Decimal(10000),
      fees: new Decimal(500),
      total: new Decimal(10500),
      broker: null,
      customer: { id: 'customer-1', customerCode: '20000001', user: { name: 'Customer One' } },
      purchase: null,
      vehicle: { id: 'vehicle-1', lotNumber: 'LOT123', auctionAccountId: 'account-1' },
    });

    const result = await service.findOne('invoice-1', {
      id: 'user-1',
      email: 'customer@example.com',
      role: 'customer' as never,
    });

    expect(result.subtotal).toBeNull();
    expect(result.fees).toBeNull();
    expect(Number(result.total)).toBe(10500);
  });

  it('transitions invoice from draft to issued', async () => {
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      status: InvoiceStatus.draft,
      issuedAt: null,
      brokerId: null,
      customerId: null,
      vehicleId: null,
      auctionAccountId: 'account-1',
    });
    prisma.invoice.update.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      status: InvoiceStatus.issued,
      auctionAccount: null,
      broker: null,
      customer: null,
      purchase: null,
      vehicle: null,
    });

    const result = await service.update('invoice-1', { status: InvoiceStatus.issued });
    expect(result.status).toBe(InvoiceStatus.issued);
    expect(prisma.invoice.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: InvoiceStatus.issued }),
      }),
    );
  });

  it('rejects invalid invoice status transition (paid -> cancelled)', async () => {
    prisma.invoice.findUnique.mockResolvedValue({
      id: 'invoice-1',
      dealerId: 'dealer-1',
      status: InvoiceStatus.paid,
    });

    await expect(service.update('invoice-1', { status: InvoiceStatus.cancelled })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('throws NotFoundException when updating a missing invoice', async () => {
    prisma.invoice.findUnique.mockResolvedValue(null);

    await expect(service.update('missing', { status: InvoiceStatus.issued })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('marks only payable invoices past their due date as overdue', async () => {
    prisma.invoice.updateMany.mockResolvedValue({ count: 2 });
    const now = new Date('2026-08-22T12:00:00.000Z');

    await expect(service.markPastDueInvoices(now)).resolves.toBe(2);
    expect(prisma.invoice.updateMany).toHaveBeenCalledWith({
      where: {
        status: { in: [InvoiceStatus.issued, InvoiceStatus.partially_paid] },
        dueAt: { lt: now },
      },
      data: { status: InvoiceStatus.overdue },
    });
  });
});
