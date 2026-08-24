import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';

import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { QUEUE_NAMES, AuctionSyncJobData } from './queue.constants';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { Role } from '../../common/enums/role.enum';

const DEFAULT_AUCTION_SYNC_WORKER_CONCURRENCY = 2;
const MAX_AUCTION_SYNC_WORKER_CONCURRENCY = 16;

function resolveAuctionSyncWorkerConcurrency() {
  const raw = process.env.AUCTION_SYNC_WORKER_CONCURRENCY;

  if (!raw) {
    return DEFAULT_AUCTION_SYNC_WORKER_CONCURRENCY;
  }

  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_AUCTION_SYNC_WORKER_CONCURRENCY;
  }

  return Math.min(parsed, MAX_AUCTION_SYNC_WORKER_CONCURRENCY);
}

@Processor(QUEUE_NAMES.AUCTION_SYNC, { concurrency: resolveAuctionSyncWorkerConcurrency() })
export class AuctionSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(AuctionSyncProcessor.name);

  constructor(
    private readonly copartSession: CopartSessionService,
    private readonly liveBiddingGateway: LiveBiddingGateway,
    private readonly notificationsService: NotificationsService,
  ) {
    super();

    this.logger.log(
      `Auction sync worker concurrency set to ${resolveAuctionSyncWorkerConcurrency()}`,
    );
  }

  async process(job: Job<AuctionSyncJobData>): Promise<unknown> {
    const { accountId, actorId, actorEmail, actorRole, dealerId, source } = job.data;
    this.logger.log(
      `Processing auction sync job ${job.id}: account=${accountId}, source=${source}`,
    );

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

      if (this.isMissingAuctionAccountError(error) || this.isSyncAlreadyRunningError(error)) {
        this.logger.warn(`Sync job ${job.id} dropped: ${message}`);

        this.liveBiddingGateway.emitJobProgress(dealerId, {
          jobId: job.id!,
          type: 'sync',
          status: 'failed',
          message,
        });

        throw new UnrecoverableError(message);
      }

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
    if (!this.isPermanentFailure(job, error)) {
      return; // Still has retries left
    }

    if (this.isMissingAuctionAccountError(error)) {
      this.logger.warn(
        `DLQ: Dropping stale sync job ${job.id} because auction account ${job.data.accountId} no longer exists`,
      );
      return;
    }

    if (this.isSyncAlreadyRunningError(error)) {
      this.logger.warn(
        `DLQ: Dropping sync job ${job.id} because auction account ${job.data.accountId} is already syncing`,
      );
      return;
    }

    this.logger.error(
      `DLQ: Sync job ${job.id} permanently failed after ${job.attemptsMade} attempts: ${error.message}`,
    );

    // Notify the actor that sync failed permanently
    try {
      await this.notificationsService.createAlert({
        userId: job.data.actorId,
        type: 'auction_sync_failed',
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
      this.logger.warn(
        `DLQ: Failed to send notification for job ${job.id}: ${notifyError instanceof Error ? notifyError.message : notifyError}`,
      );
    }
  }

  private isPermanentFailure(job: Job<AuctionSyncJobData>, error: Error) {
    return error.name === 'UnrecoverableError' || job.attemptsMade >= (job.opts.attempts ?? 1);
  }

  private isMissingAuctionAccountError(error: unknown) {
    return (
      (error instanceof NotFoundException || error instanceof Error) &&
      error.message === 'Auction account not found'
    );
  }

  private isSyncAlreadyRunningError(error: unknown) {
    return (
      (error instanceof ConflictException || error instanceof Error) &&
      error.message === 'Auction account sync already in progress'
    );
  }
}
