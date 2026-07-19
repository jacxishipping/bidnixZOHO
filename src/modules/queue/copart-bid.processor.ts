import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { QUEUE_NAMES, CopartBidJobData } from './queue.constants';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { Role } from '../../common/enums/role.enum';

@Processor(QUEUE_NAMES.COPART_BID, { concurrency: 1 })
export class CopartBidProcessor extends WorkerHost {
  private readonly logger = new Logger(CopartBidProcessor.name);

  constructor(
    private readonly copartSession: CopartSessionService,
    private readonly liveBiddingGateway: LiveBiddingGateway,
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job<CopartBidJobData>): Promise<unknown> {
    const { accountId, vehicleId, lotNumber, amount, actorId, actorEmail, actorRole, dealerId } =
      job.data;
    this.logger.log(
      `Processing bid job ${job.id}: lot=${lotNumber ?? vehicleId}, amount=${amount}`,
    );

    const actor: AuthUser = { id: actorId, email: actorEmail, role: actorRole as Role };

    this.liveBiddingGateway.emitBidJobProgress(dealerId, actorId, {
      jobId: job.id!,
      type: 'bid',
      status: 'active',
      message: `Placing bid $${amount} on ${lotNumber ?? vehicleId}…`,
    });

    try {
      const result = await this.copartSession.placeBidForActor(
        { accountId, vehicleId, lotNumber, amount },
        actor,
      );

      this.liveBiddingGateway.emitCopartBidResult(dealerId, actorId, {
        jobId: job.id!,
        accountId,
        vehicleId,
        lotNumber,
        amount,
        accepted: result.remoteAccepted,
        message: result.message,
        diagnostics: result.diagnostics?.map((d) => ({
          step: d.step,
          status: d.status,
          message: d.message,
        })),
      });

      this.liveBiddingGateway.emitBidJobProgress(dealerId, actorId, {
        jobId: job.id!,
        type: 'bid',
        status: 'completed',
        message: result.remoteAccepted
          ? `Bid $${amount} accepted`
          : `Bid rejected: ${result.message}`,
      });

      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Bid job ${job.id} failed: ${message}`);

      this.liveBiddingGateway.emitBidJobProgress(dealerId, actorId, {
        jobId: job.id!,
        type: 'bid',
        status: 'failed',
        message,
      });

      throw error;
    }
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<CopartBidJobData>, error: Error) {
    if (job.attemptsMade < (job.opts.attempts ?? 1)) {
      return; // Still has retries left
    }

    this.logger.error(
      `DLQ: Bid job ${job.id} permanently failed after ${job.attemptsMade} attempts: ${error.message}`,
    );

    try {
      await this.notificationsService.createAlert({
        userId: job.data.actorId,
        type: 'system_alert',
        title: 'Bid Placement Failed',
        body: `Bid of $${job.data.amount} on lot ${job.data.lotNumber ?? job.data.vehicleId} failed after ${job.attemptsMade} retries: ${error.message}`,
        data: {
          jobId: job.id,
          accountId: job.data.accountId,
          vehicleId: job.data.vehicleId,
          lotNumber: job.data.lotNumber,
          amount: job.data.amount,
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
}
