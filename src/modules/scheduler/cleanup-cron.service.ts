import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { PrismaService } from '../../database/prisma.service';

/** Models that use soft-delete (deletedAt column). */
const SOFT_DELETE_MODELS = ['dealer', 'broker', 'customer', 'vehicle', 'auctionAccount'] as const;

/** Records soft-deleted more than this many days ago are permanently purged. */
const RETENTION_DAYS = 30;

@Injectable()
export class CleanupCronService {
  private readonly logger = new Logger(CleanupCronService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Runs daily at 3 AM to purge old soft-deleted rows. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM, { name: 'soft-delete-cleanup' })
  async purgeOldSoftDeletes() {
    if (process.env.SCHEDULER_ENABLED === 'false') {
      this.logger.warn('Soft-delete cleanup cron is disabled (SCHEDULER_ENABLED=false)');
      return;
    }

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - RETENTION_DAYS);

    this.logger.log(`Purging soft-deleted records older than ${cutoff.toISOString()}`);

    // Delete in dependency-safe order: children first
    const order: (typeof SOFT_DELETE_MODELS)[number][] = [
      'vehicle',
      'auctionAccount',
      'customer',
      'broker',
      'dealer',
    ];

    let totalPurged = 0;

    for (const model of order) {
      try {
        const result = await (this.prisma[model] as any).deleteMany({
          where: {
            deletedAt: { not: null, lt: cutoff },
          },
        });
        if (result.count > 0) {
          this.logger.log(`Purged ${result.count} ${model} record(s)`);
          totalPurged += result.count;
        }
      } catch (error: any) {
        this.logger.error(`Failed to purge ${model}: ${error.message}`);
      }
    }

    this.logger.log(`Cleanup complete — ${totalPurged} total records purged`);
  }

  /** Runs daily at 3:30 AM to prune expired auth tokens, stale rate-limit rows, and old sent outbox emails. */
  @Cron('30 3 * * *', { name: 'expired-tokens-and-outbox-cleanup' })
  async purgeExpiredTokensAndOutbox() {
    if (process.env.SCHEDULER_ENABLED === 'false') {
      return;
    }

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

    const tasks: Array<{ label: string; run: () => Promise<{ count: number }> }> = [
      {
        label: 'refreshToken',
        run: () =>
          this.prisma.refreshToken.deleteMany({
            where: {
              OR: [{ expiresAt: { lt: thirtyDaysAgo } }, { revokedAt: { lt: thirtyDaysAgo } }],
            },
          }),
      },
      {
        label: 'emailVerificationToken',
        run: () =>
          this.prisma.emailVerificationToken.deleteMany({
            where: {
              OR: [{ expiresAt: { lt: sevenDaysAgo } }, { consumedAt: { lt: sevenDaysAgo } }],
            },
          }),
      },
      {
        label: 'passwordResetToken',
        run: () =>
          this.prisma.passwordResetToken.deleteMany({
            where: {
              OR: [{ expiresAt: { lt: sevenDaysAgo } }, { consumedAt: { lt: sevenDaysAgo } }],
            },
          }),
      },
      {
        label: 'loginRateLimit',
        run: () =>
          this.prisma.loginRateLimit.deleteMany({
            where: {
              resetAt: { lt: sevenDaysAgo },
            },
          }),
      },
      {
        label: 'emailOutbox',
        run: () =>
          this.prisma.emailOutbox.deleteMany({
            where: {
              status: { in: ['sent', 'failed'] },
              updatedAt: { lt: thirtyDaysAgo },
            },
          }),
      },
    ];

    let totalPruned = 0;
    for (const task of tasks) {
      try {
        const res = await task.run();
        if (res.count > 0) {
          this.logger.log(`Pruned ${res.count} expired ${task.label} record(s)`);
          totalPruned += res.count;
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Failed to prune ${task.label}: ${message}`);
      }
    }

    this.logger.log(`Token/outbox cleanup complete — ${totalPruned} total records pruned`);
  }
}
