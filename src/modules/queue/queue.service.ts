import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';

import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../database/prisma.service';
import { QUEUE_NAMES, CopartBidJobData, AuctionSyncJobData } from './queue.constants';

const QUEUE_OPERATION_TIMEOUT_MS = 3000;

export type QueueKind = 'bid' | 'sync';

export type QueueJobSummary = {
  queue: QueueKind;
  jobId: string;
  name: string;
  status: string;
  attemptsMade: number;
  attemptsConfigured: number;
  failedReason: string | null;
  processedOn: number | null;
  finishedOn: number | null;
  data: CopartBidJobData | AuctionSyncJobData;
};

@Injectable()
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.COPART_BID) private readonly bidQueue: Queue<CopartBidJobData>,
    @InjectQueue(QUEUE_NAMES.AUCTION_SYNC) private readonly syncQueue: Queue<AuctionSyncJobData>,
    private readonly prisma: PrismaService,
  ) {}

  private resolveQueue(kind: QueueKind) {
    return kind === 'bid' ? this.bidQueue : this.syncQueue;
  }

  private async toJobSummary(
    kind: QueueKind,
    job: Job<CopartBidJobData | AuctionSyncJobData>,
  ): Promise<QueueJobSummary> {
    const state = await this.withTimeout(job.getState(), `${kind} queue state`);

    return {
      queue: kind,
      jobId: String(job.id),
      name: job.name,
      status: state,
      attemptsMade: job.attemptsMade,
      attemptsConfigured: job.opts.attempts ?? 1,
      failedReason: job.failedReason ?? null,
      processedOn: job.processedOn ?? null,
      finishedOn: job.finishedOn ?? null,
      data: job.data,
    };
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    label: string,
    timeoutMs = QUEUE_OPERATION_TIMEOUT_MS,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private async ensureQueueAvailable(queue: Queue, label: string) {
    const client = await this.withTimeout(queue.client, `${label} client connection`);
    await this.withTimeout(client.ping(), `${label} ping`);
  }

  private async resolveDealerId(actor: AuthUser): Promise<string> {
    const broker = await this.prisma.broker.findFirst({
      where: { userId: actor.id, deletedAt: null },
      select: { dealerId: true },
    });
    return broker?.dealerId ?? '';
  }

  private async resolveSyncDealerId(actor: AuthUser, accountId: string): Promise<string> {
    const actorDealerId = await this.resolveDealerId(actor);

    if (actorDealerId) {
      return actorDealerId;
    }

    const account = await this.prisma.auctionAccount.findUnique({
      where: { id: accountId, deletedAt: null },
      select: { dealerId: true },
    });

    return account?.dealerId ?? '';
  }

  async enqueueBid(params: {
    accountId: string;
    vehicleId: string;
    lotNumber?: string;
    amount: number;
    actor: AuthUser;
  }) {
    const dealerId = await this.resolveSyncDealerId(params.actor, params.accountId);

    await this.ensureQueueAvailable(this.bidQueue, 'Copart bid queue');

    const job = await this.withTimeout(
      this.bidQueue.add(
        'place-bid',
        {
          accountId: params.accountId,
          vehicleId: params.vehicleId,
          lotNumber: params.lotNumber,
          amount: params.amount,
          actorId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          dealerId,
        },
        {
          // Live auction bids are non-idempotent; never auto-retry on ambiguous failures.
          attempts: 1,
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 50 },
        },
      ),
      'Copart bid queue add',
    );

    this.logger.log(`Enqueued bid job ${job.id}: lot=${params.lotNumber ?? params.vehicleId}`);

    return {
      jobId: job.id,
      status: 'queued',
      message: `Bid of $${params.amount} queued for processing`,
    };
  }

  async enqueueSync(params: { accountId: string; actor: AuthUser; source: 'manual' | 'cron' }) {
    const dealerId = await this.resolveSyncDealerId(params.actor, params.accountId);
    const jobId = `sync-${params.accountId}`;

    await this.ensureQueueAvailable(this.syncQueue, 'Auction sync queue');

    const existingJob = await this.withTimeout(
      this.syncQueue.getJob(jobId),
      'Auction sync queue get',
    );

    if (existingJob) {
      const existingState = await this.withTimeout(
        existingJob.getState(),
        'Auction sync queue state',
      );

      if (
        ['active', 'waiting', 'delayed', 'prioritized', 'paused', 'waiting-children'].includes(
          existingState,
        )
      ) {
        return {
          jobId: existingJob.id,
          status: existingState === 'active' ? 'active' : 'queued',
          message: 'Auction sync already queued or in progress',
        };
      }

      if (['completed', 'failed'].includes(existingState)) {
        await this.withTimeout(existingJob.remove(), 'Auction sync queue remove');
      }
    }

    const job = await this.withTimeout(
      this.syncQueue.add(
        'sync-account',
        {
          accountId: params.accountId,
          actorId: params.actor.id,
          actorEmail: params.actor.email,
          actorRole: params.actor.role,
          dealerId,
          source: params.source,
        },
        {
          jobId,
          attempts: 3,
          backoff: { type: 'exponential', delay: 10000 },
          removeOnComplete: { count: 50 },
          removeOnFail: { count: 25 },
        },
      ),
      'Auction sync queue add',
    );

    this.logger.log(`Enqueued sync job ${job.id}: account=${params.accountId}`);

    return {
      jobId: job.id,
      status: 'queued',
      message: 'Auction sync queued for processing',
    };
  }

  private async assertJobAccess(
    jobData: CopartBidJobData | AuctionSyncJobData,
    actor?: AuthUser,
  ): Promise<void> {
    if (!actor || actor.role === Role.ADMIN) {
      return;
    }

    if (jobData.actorId === actor.id) {
      return;
    }

    if (actor.role === Role.DEALER && jobData.dealerId) {
      const owned = await this.prisma.dealer.findFirst({
        where: { id: jobData.dealerId, ownerId: actor.id },
        select: { id: true },
      });
      if (owned) {
        return;
      }
    }

    throw new ForbiddenException('You do not have access to this job');
  }

  async getBidJobStatus(jobId: string, actor?: AuthUser) {
    const job = await this.bidQueue.getJob(jobId);
    if (!job) return null;

    await this.assertJobAccess(job.data, actor);

    const state = await job.getState();
    return {
      jobId: job.id,
      status: state,
      data: job.data,
      result: job.returnvalue,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
    };
  }

  async getSyncJobStatus(jobId: string, actor?: AuthUser) {
    const job = await this.syncQueue.getJob(jobId);
    if (!job) return null;

    await this.assertJobAccess(job.data, actor);

    const state = await job.getState();
    return {
      jobId: job.id,
      status: state,
      data: job.data,
      result: job.returnvalue,
      failedReason: job.failedReason,
      attemptsMade: job.attemptsMade,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
    };
  }

  async listFailedJobs(options: { type?: QueueKind; limit: number }): Promise<QueueJobSummary[]> {
    const kinds: QueueKind[] = options.type ? [options.type] : ['sync', 'bid'];
    const jobs: QueueJobSummary[][] = await Promise.all(
      kinds.map(async (kind) => {
        const queue = this.resolveQueue(kind);
        await this.ensureQueueAvailable(queue, `${kind} queue`);
        const failedJobs = await this.withTimeout(
          queue.getJobs(['failed'], 0, Math.max(options.limit - 1, 0), true) as Promise<
            Array<Job<CopartBidJobData | AuctionSyncJobData>>
          >,
          `${kind} queue failed jobs`,
        );

        return Promise.all(failedJobs.map((job) => this.toJobSummary(kind, job)));
      }),
    );

    return jobs
      .flat()
      .sort(
        (left, right) =>
          (right.finishedOn ?? right.processedOn ?? 0) - (left.finishedOn ?? left.processedOn ?? 0),
      )
      .slice(0, options.limit);
  }

  async retrySyncJob(jobId: string) {
    await this.ensureQueueAvailable(this.syncQueue, 'Auction sync queue');

    const job = await this.withTimeout(this.syncQueue.getJob(jobId), 'Auction sync queue get');

    if (!job) {
      throw new NotFoundException('Sync job not found');
    }

    const state = await this.withTimeout(job.getState(), 'Auction sync queue state');

    if (state !== 'failed') {
      throw new BadRequestException('Only failed sync jobs can be retried');
    }

    await this.withTimeout(job.retry(), 'Auction sync queue retry');

    return this.getSyncJobStatus(jobId);
  }
}
