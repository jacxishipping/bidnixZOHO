import { NotificationType } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { EmailService } from './email.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    userPushToken: { findMany: jest.Mock };
    notificationPreference: { upsert: jest.Mock };
    notificationEvent: { create: jest.Mock; update: jest.Mock };
  };
  let emailService: { send: jest.Mock };
  let service: NotificationsService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
      userPushToken: { findMany: jest.fn().mockResolvedValue([]) },
      notificationPreference: {
        upsert: jest.fn().mockResolvedValue({
          bidEvents: true,
          saleChanges: true,
          approvalRequests: true,
          paymentDue: true,
          syncFailures: true,
        }),
      },
      notificationEvent: {
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    emailService = { send: jest.fn().mockResolvedValue(true) };

    service = new NotificationsService(
      prisma as unknown as PrismaService,
      emailService as unknown as EmailService,
    );
  });

  it('skips alert creation when the user does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await service.createAlert({
      userId: 'missing-user',
      type: NotificationType.system_alert,
      title: 'Auction Sync Failed',
      body: 'The sync job failed.',
    });

    expect(result).toBeNull();
    expect(prisma.notificationEvent.create).not.toHaveBeenCalled();
  });

  it('creates an alert for an existing user', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
    prisma.notificationEvent.create.mockResolvedValue({
      id: 'notification-1',
      title: 'Auction Sync Failed',
      body: 'The sync job failed.',
      data: null,
    });

    const result = await service.createAlert({
      userId: 'user-1',
      type: NotificationType.system_alert,
      title: 'Auction Sync Failed',
      body: 'The sync job failed.',
    });

    expect(prisma.notificationEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        type: NotificationType.system_alert,
      }),
    });
    expect(result).toEqual(expect.objectContaining({ id: 'notification-1' }));
  });

  it('does not create an alert when its category is disabled', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
    prisma.notificationPreference.upsert.mockResolvedValue({
      bidEvents: true,
      saleChanges: true,
      approvalRequests: true,
      paymentDue: true,
      syncFailures: false,
    });

    await expect(
      service.createAlert({
        userId: 'user-1',
        type: NotificationType.auction_sync_failed,
        title: 'Auction Sync Failed',
        body: 'The sync job failed.',
      }),
    ).resolves.toBeNull();
    expect(prisma.notificationEvent.create).not.toHaveBeenCalled();
  });

  it('alerts both broker and customer with branded email when a bid is outbid', async () => {
    prisma.broker.findUnique.mockResolvedValue({ userId: 'broker-user-1' });
    prisma.customer.findUnique.mockResolvedValue({ userId: 'customer-user-1' });
    prisma.user.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      Promise.resolve({ id: where.id, email: `${where.id}@bidnix.io` }),
    );
    prisma.notificationEvent.create.mockImplementation(({ data }: { data: any }) =>
      Promise.resolve({ id: `notif-${data.userId}`, ...data }),
    );

    await service.createBidStatusAlertForBrokerId({
      brokerId: 'broker-1',
      customerId: 'customer-1',
      vehicleId: 'veh-1',
      bidId: 'bid-1',
      lotNumber: '55443322',
      amount: 7200,
      status: 'outbid' as never,
      source: 'copart',
    });

    expect(prisma.notificationEvent.create).toHaveBeenCalledTimes(2);
    expect(emailService.send).toHaveBeenCalledWith(
      'broker-user-1@bidnix.io',
      'Outbid on Lot 55443322',
      expect.stringContaining('BID OUTBID'),
    );
    expect(emailService.send).toHaveBeenCalledWith(
      'customer-user-1@bidnix.io',
      'Outbid on Lot 55443322',
      expect.stringContaining('55443322'),
    );
  });
});
