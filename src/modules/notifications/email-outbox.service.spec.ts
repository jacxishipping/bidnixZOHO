import { EmailOutboxStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';

import { EmailOutboxService } from './email-outbox.service';
import type { EmailService } from './email.service';

const createMessage = (overrides: Record<string, unknown> = {}) => ({
  id: 'message-1',
  userId: 'user-1',
  to: 'to@example.com',
  subject: 'Subject',
  html: '<p>Hi</p>',
  status: EmailOutboxStatus.pending,
  attempts: 0,
  availableAt: new Date('2026-01-01T00:00:00Z'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  lastError: null,
  sentAt: null,
  ...overrides,
});

describe('EmailOutboxService', () => {
  const prisma = {
    emailOutbox: { findMany: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
  };
  const emailService = { send: jest.fn() };
  let service: EmailOutboxService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.emailOutbox.findMany.mockResolvedValue([]);
    prisma.emailOutbox.updateMany.mockResolvedValue({ count: 1 });
    prisma.emailOutbox.update.mockResolvedValue({});
    emailService.send.mockResolvedValue(true);
    service = new EmailOutboxService(
      prisma as unknown as PrismaService,
      emailService as unknown as EmailService,
    );
  });

  describe('enqueueInTransaction', () => {
    it('writes the message through the provided transaction', async () => {
      const transaction = {
        emailOutbox: { create: jest.fn().mockResolvedValue({ id: 'message-1' }) },
      };
      const message = { userId: 'user-1', to: 'to@example.com', subject: 'S', html: '<p>H</p>' };

      await expect(service.enqueueInTransaction(transaction as never, message)).resolves.toEqual({
        id: 'message-1',
      });
      expect(transaction.emailOutbox.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          to: 'to@example.com',
          subject: 'S',
          html: '<p>H</p>',
        },
      });
    });
  });

  describe('deliverPending', () => {
    it('selects due messages that still have attempts left', async () => {
      await service.deliverPending(10);

      expect(prisma.emailOutbox.findMany).toHaveBeenCalledWith({
        where: {
          status: { in: [EmailOutboxStatus.pending, EmailOutboxStatus.failed] },
          availableAt: { lte: expect.any(Date) },
          attempts: { lt: 6 },
        },
        orderBy: { createdAt: 'asc' },
        take: 10,
      });
      expect(emailService.send).not.toHaveBeenCalled();
    });

    it('marks a delivered message as sent', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([createMessage()]);

      await expect(service.deliverPending()).resolves.toEqual({ sent: 1, failed: 0 });

      expect(emailService.send).toHaveBeenCalledWith('to@example.com', 'Subject', '<p>Hi</p>');
      expect(prisma.emailOutbox.update).toHaveBeenCalledWith({
        where: { id: 'message-1' },
        data: {
          status: EmailOutboxStatus.sent,
          sentAt: expect.any(Date),
          lastError: null,
        },
      });
    });

    it('skips a message another worker has already claimed', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([createMessage()]);
      prisma.emailOutbox.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.deliverPending()).resolves.toEqual({ sent: 0, failed: 0 });
      expect(emailService.send).not.toHaveBeenCalled();
    });

    it('claims a message optimistically before sending it', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([createMessage({ attempts: 2 })]);

      await service.deliverPending();

      expect(prisma.emailOutbox.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'message-1',
          status: { in: [EmailOutboxStatus.pending, EmailOutboxStatus.failed] },
          attempts: 2,
          availableAt: { lte: expect.any(Date) },
        },
        data: { status: EmailOutboxStatus.sending, attempts: { increment: 1 } },
      });
    });

    it('reschedules a failed message with exponential backoff', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([createMessage({ attempts: 2 })]);
      emailService.send.mockResolvedValue(false);

      await expect(service.deliverPending()).resolves.toEqual({ sent: 0, failed: 1 });

      expect(prisma.emailOutbox.update).toHaveBeenCalledWith({
        where: { id: 'message-1' },
        data: {
          status: EmailOutboxStatus.failed,
          availableAt: expect.any(Date),
          lastError: 'SMTP delivery failed on attempt 3',
        },
      });

      const availableAt = prisma.emailOutbox.update.mock.calls[0][0].data.availableAt as Date;
      expect(availableAt.getTime()).toBeGreaterThan(Date.now() + 7 * 60 * 1000);
      expect(availableAt.getTime()).toBeLessThanOrEqual(Date.now() + 9 * 60 * 1000);
    });

    it('caps the backoff at one hour', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([createMessage({ attempts: 5 })]);
      emailService.send.mockResolvedValue(false);

      await service.deliverPending();

      const availableAt = prisma.emailOutbox.update.mock.calls[0][0].data.availableAt as Date;
      expect(availableAt.getTime() - Date.now()).toBeLessThanOrEqual(60 * 60 * 1000);
      expect(availableAt.getTime() - Date.now()).toBeGreaterThan(59 * 60 * 1000);
    });

    it('counts a mixed batch', async () => {
      prisma.emailOutbox.findMany.mockResolvedValue([
        createMessage({ id: 'ok' }),
        createMessage({ id: 'bad' }),
      ]);
      emailService.send.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

      await expect(service.deliverPending()).resolves.toEqual({ sent: 1, failed: 1 });
    });
  });
});
