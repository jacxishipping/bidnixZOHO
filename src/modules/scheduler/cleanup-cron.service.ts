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
}
