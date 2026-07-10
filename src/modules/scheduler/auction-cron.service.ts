import { Injectable, Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';

import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../queue/queue.service';

@Injectable()
export class AuctionCronService {
  private readonly logger = new Logger(AuctionCronService.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onModuleInit() {
    if (process.env.SCHEDULER_ENABLED === 'false') {
      this.logger.warn('Auction sync cron is disabled (SCHEDULER_ENABLED=false)');
      return;
    }

    if (!this.config.auctionSyncEnabled) {
      this.logger.warn('Auction sync cron is disabled (AUCTION_SYNC_ENABLED=false)');
      return;
    }

    const cronExpression = this.config.auctionSyncCron;
    this.logger.log(`Registering auction sync cron: ${cronExpression}`);

    const job = CronJob.from({
      cronTime: cronExpression,
      onTick: () => {
        void this.syncAllActiveAccounts();
      },
      start: true,
    });

    this.schedulerRegistry.addCronJob('auction-sync', job);
  }

  async syncAllActiveAccounts() {
    this.logger.log('Cron: syncing all active auction accounts…');

    const accounts = await this.prisma.auctionAccount.findMany({
      where: {
        status: 'active',
        deletedAt: null,
        platform: 'copart',
      },
      include: {
        dealer: {
          include: {
            owner: { select: { id: true, email: true, role: true } },
            brokers: {
              where: { deletedAt: null },
              take: 1,
              include: { user: { select: { id: true, email: true, role: true } } },
            },
          },
        },
      },
    });

    if (accounts.length === 0) {
      this.logger.log('Cron: no active Copart accounts to sync');
      return;
    }

    const enqueueResults = await Promise.allSettled(
      accounts.map(async (account) => {
        // Prefer dealer owner, then fallback to broker.
        let actor: { id: string; email: string; role: string } | null = null;

        if (account.dealer?.owner) {
          actor = {
            id: account.dealer.owner.id,
            email: account.dealer.owner.email ?? '',
            role: account.dealer.owner.role,
          };
        } else {
          const broker = account.dealer?.brokers?.[0];
          if (broker) {
            actor = {
              id: broker.user.id,
              email: broker.user.email ?? '',
              role: broker.user.role,
            };
          }
        }

        if (!actor) {
          this.logger.warn(
            `Cron: skipping account ${account.id} — no valid actor found for dealer ${account.dealerId}`,
          );
          return false;
        }

        await this.queueService.enqueueSync({
          accountId: account.id,
          actor: {
            id: actor.id,
            email: actor.email,
            role: actor.role as any,
          },
          source: 'cron',
        });
        return true;
      }),
    );

    let queued = 0;

    enqueueResults.forEach((result, index) => {
      const accountId = accounts[index]?.id;

      if (result.status === 'fulfilled') {
        if (result.value) {
          queued += 1;
        }
        return;
      }

      this.logger.error(
        `Cron: failed to enqueue sync for account ${accountId}: ${result.reason instanceof Error ? result.reason.message : result.reason}`,
      );
    });

    this.logger.log(`Cron: enqueued sync for ${queued}/${accounts.length} accounts`);
  }
}
