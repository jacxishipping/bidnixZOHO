import { NotificationType } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { EmailService } from './email.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    userPushToken: { findMany: jest.Mock };
    notificationPreference: { upsert: jest.Mock };
    notificationEvent: { create: jest.Mock; update: jest.Mock };
  };
  let service: NotificationsService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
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

    service = new NotificationsService(prisma as unknown as PrismaService, {} as EmailService);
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
});
