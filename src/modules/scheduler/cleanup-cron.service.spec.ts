import { Logger } from '@nestjs/common';

import type { PrismaService } from '../../database/prisma.service';

import { CleanupCronService } from './cleanup-cron.service';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('CleanupCronService', () => {
  const model = () => ({ deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
  let prisma: Record<string, { deleteMany: jest.Mock }>;
  let service: CleanupCronService;
  const originalSchedulerEnabled = process.env.SCHEDULER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    prisma = {
      dealer: model(),
      broker: model(),
      customer: model(),
      vehicle: model(),
      auctionAccount: model(),
      refreshToken: model(),
      emailVerificationToken: model(),
      passwordResetToken: model(),
      loginRateLimit: model(),
      emailOutbox: model(),
    };
    service = new CleanupCronService(prisma as unknown as PrismaService);
    delete process.env.SCHEDULER_ENABLED;
  });

  afterEach(() => {
    if (originalSchedulerEnabled === undefined) delete process.env.SCHEDULER_ENABLED;
    else process.env.SCHEDULER_ENABLED = originalSchedulerEnabled;
    jest.restoreAllMocks();
  });

  describe('purgeOldSoftDeletes', () => {
    it('purges soft-deleted rows older than 30 days, children first', async () => {
      const order: string[] = [];
      for (const name of Object.keys(prisma)) {
        prisma[name].deleteMany.mockImplementation(async () => {
          order.push(name);
          return { count: name === 'vehicle' ? 2 : name === 'dealer' ? 1 : 0 };
        });
      }

      await service.purgeOldSoftDeletes();

      expect(order).toEqual(['vehicle', 'auctionAccount', 'customer', 'broker', 'dealer']);
      const where = prisma.vehicle.deleteMany.mock.calls[0][0].where;
      expect(where.deletedAt.not).toBeNull();
      expect(Date.now() - where.deletedAt.lt.getTime()).toBeGreaterThanOrEqual(30 * DAY_MS - 1000);
      expect(Date.now() - where.deletedAt.lt.getTime()).toBeLessThanOrEqual(30 * DAY_MS + 1000);
    });

    it('keeps purging other models when one fails', async () => {
      prisma.vehicle.deleteMany.mockRejectedValue(new Error('FK constraint'));

      await expect(service.purgeOldSoftDeletes()).resolves.toBeUndefined();

      expect(prisma.auctionAccount.deleteMany).toHaveBeenCalled();
      expect(prisma.dealer.deleteMany).toHaveBeenCalled();
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to purge vehicle: FK constraint'),
      );
    });

    it('does nothing when the scheduler is disabled', async () => {
      process.env.SCHEDULER_ENABLED = 'false';

      await service.purgeOldSoftDeletes();

      expect(prisma.vehicle.deleteMany).not.toHaveBeenCalled();
      expect(prisma.dealer.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('purgeExpiredTokensAndOutbox', () => {
    it('prunes expired auth tokens, rate limits and old outbox mail', async () => {
      await service.purgeExpiredTokensAndOutbox();

      const thirtyDaysAgo = expect.any(Date);
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [{ expiresAt: { lt: thirtyDaysAgo } }, { revokedAt: { lt: thirtyDaysAgo } }],
        },
      });
      expect(prisma.emailVerificationToken.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [{ expiresAt: { lt: thirtyDaysAgo } }, { consumedAt: { lt: thirtyDaysAgo } }],
        },
      });
      expect(prisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
        where: {
          OR: [{ expiresAt: { lt: thirtyDaysAgo } }, { consumedAt: { lt: thirtyDaysAgo } }],
        },
      });
      expect(prisma.loginRateLimit.deleteMany).toHaveBeenCalledWith({
        where: { resetAt: { lt: thirtyDaysAgo } },
      });
      expect(prisma.emailOutbox.deleteMany).toHaveBeenCalledWith({
        where: { status: { in: ['sent', 'failed'] }, updatedAt: { lt: thirtyDaysAgo } },
      });
    });

    it('uses a 7 day window for token and rate-limit rows', async () => {
      await service.purgeExpiredTokensAndOutbox();

      const where = prisma.emailVerificationToken.deleteMany.mock.calls[0][0].where;
      const cutoff = where.OR[0].expiresAt.lt as Date;
      expect(Date.now() - cutoff.getTime()).toBeGreaterThanOrEqual(7 * DAY_MS - 1000);
      expect(Date.now() - cutoff.getTime()).toBeLessThanOrEqual(7 * DAY_MS + 1000);
    });

    it('continues when one pruning task fails', async () => {
      prisma.refreshToken.deleteMany.mockRejectedValue(new Error('deadlock'));

      await expect(service.purgeExpiredTokensAndOutbox()).resolves.toBeUndefined();

      expect(prisma.emailOutbox.deleteMany).toHaveBeenCalled();
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to prune refreshToken: deadlock'),
      );
    });

    it('does nothing when the scheduler is disabled', async () => {
      process.env.SCHEDULER_ENABLED = 'false';

      await service.purgeExpiredTokensAndOutbox();

      expect(prisma.refreshToken.deleteMany).not.toHaveBeenCalled();
      expect(prisma.emailOutbox.deleteMany).not.toHaveBeenCalled();
    });
  });
});
