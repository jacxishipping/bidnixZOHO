import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { QUEUE_NAMES, AuctionSyncJobData } from './queue.constants';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { Role } from '../../common/enums/role.enum';

@Processor(QUEUE_NAMES.AUCTION_SYNC, { concurrency: 2 })
export class AuctionSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(AuctionSyncProcessor.name);

  constructor(
    private readonly copartSession: CopartSessionService,
    private readonly liveBiddingGateway: LiveBiddingGateway,
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<AuctionSyncJobData>): Promise<unknown> {
    const { accountId, actorId, actorEmail, actorRole, dealerId, source } = job.data;
    this.logger.log(`Processing auction sync job ${job.id}: account=${accountId}, source=${source}`);

    this.liveBiddingGateway.emitJobProgress(dealerId, {
      jobId: job.id!,
      type: 'sync',
      status: 'active',
      message: `Syncing auction data for account ${accountId}…`,
    });

    const actor: AuthUser = { id: actorId, email: actorEmail, role: actorRole as Role };

    try {
      const result = await this.copartSession.runForAccount(accountId, actor);

      this.liveBiddingGateway.emitAuctionSyncComplete(dealerId, {
        accountId,
        platform: 'copart',
        vehiclesSynced: 0,
        bidsSynced: 0,
        syncedAt: new Date().toISOString(),
      });

      this.liveBiddingGateway.emitJobProgress(dealerId, {
        jobId: job.id!,
        type: 'sync',
        status: 'completed',
        message: `Sync completed for account ${accountId}`,
      });

      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Sync job ${job.id} failed: ${message}`);

      this.liveBiddingGateway.emitJobProgress(dealerId, {
        jobId: job.id!,
        type: 'sync',
        status: 'failed',
        message,
      });

      throw error;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<AuctionSyncJobData>, error: Error) {
    if (job.attemptsMade < (job.opts.attempts ?? 1)) {
      return; // Still has retries left
    }

    this.logger.error(`DLQ: Sync job ${job.id} permanently failed after ${job.attemptsMade} attempts: ${error.message}`);

    // Notify the actor that sync failed permanently
    try {
      await this.notificationsService.createAlert({
        userId: job.data.actorId,
        type: 'system_alert',
        title: 'Auction Sync Failed',
        body: `Sync for account ${job.data.accountId} failed after ${job.attemptsMade} retries: ${error.message}`,
        data: {
          jobId: job.id,
          accountId: job.data.accountId,
          error: error.message,
          failedAt: new Date().toISOString(),
        },
      });
    } catch (notifyError) {
      this.logger.warn(`DLQ: Failed to send notification for job ${job.id}: ${notifyError instanceof Error ? notifyError.message : notifyError}`);
    }
  }
}
