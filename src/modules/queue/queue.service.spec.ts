import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';

import { Role } from '../../common/enums/role.enum';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';
import type { PrismaService } from '../../database/prisma.service';

import { QueueService } from './queue.service';

const createJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  name: 'place-bid',
  data: { actorId: 'actor-1', dealerId: 'dealer-1' } as Record<string, unknown>,
  attemptsMade: 0,
  opts: {} as Record<string, unknown>,
  failedReason: undefined as string | undefined,
  processedOn: undefined as number | undefined,
  finishedOn: undefined as number | undefined,
  returnvalue: undefined as unknown,
  getState: jest.fn().mockResolvedValue('waiting'),
  remove: jest.fn().mockResolvedValue(undefined),
  retry: jest.fn().mockResolvedValue(undefined),
  ...overrides,
});

const createQueue = () => ({
  client: Promise.resolve({ ping: jest.fn().mockResolvedValue('PONG') }),
  add: jest.fn(),
  getJob: jest.fn(),
  getJobs: jest.fn(),
});

const actor = (role: Role, id = 'actor-1'): AuthUser =>
  ({ id, email: 'dealer@example.com', role }) as AuthUser;

describe('QueueService', () => {
  let bidQueue: ReturnType<typeof createQueue>;
  let syncQueue: ReturnType<typeof createQueue>;
  let prisma: {
    broker: { findFirst: jest.Mock };
    auctionAccount: { findUnique: jest.Mock };
    dealer: { findFirst: jest.Mock };
  };
  let service: QueueService;

  beforeEach(() => {
    jest.clearAllMocks();
    bidQueue = createQueue();
    syncQueue = createQueue();
    prisma = {
      broker: { findFirst: jest.fn().mockResolvedValue(null) },
      auctionAccount: { findUnique: jest.fn().mockResolvedValue(null) },
      dealer: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    service = new QueueService(
      bidQueue as unknown as Queue,
      syncQueue as unknown as Queue,
      prisma as unknown as PrismaService,
    );
  });

  describe('enqueueBid', () => {
    it('queues a non-retryable bid with the actor context', async () => {
      prisma.broker.findFirst.mockResolvedValue({ dealerId: 'dealer-9' });
      bidQueue.add.mockResolvedValue(createJob());

      await expect(
        service.enqueueBid({
          accountId: 'account-1',
          vehicleId: 'vehicle-1',
          lotNumber: '123',
          amount: 2500,
          actor: actor(Role.DEALER),
        }),
      ).resolves.toEqual({
        jobId: 'job-1',
        status: 'queued',
        message: 'Bid of $2500 queued for processing',
      });

      expect(bidQueue.add).toHaveBeenCalledWith(
        'place-bid',
        {
          accountId: 'account-1',
          vehicleId: 'vehicle-1',
          lotNumber: '123',
          amount: 2500,
          actorId: 'actor-1',
          actorEmail: 'dealer@example.com',
          actorRole: Role.DEALER,
          dealerId: 'dealer-9',
        },
        { attempts: 1, removeOnComplete: { count: 100 }, removeOnFail: { count: 50 } },
      );
    });

    it('falls back to the auction account dealer when the actor has no broker record', async () => {
      prisma.auctionAccount.findUnique.mockResolvedValue({ dealerId: 'dealer-account' });
      bidQueue.add.mockResolvedValue(createJob());

      await service.enqueueBid({
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        amount: 100,
        actor: actor(Role.DEALER),
      });

      expect(prisma.auctionAccount.findUnique).toHaveBeenCalledWith({
        where: { id: 'account-1', deletedAt: null },
        select: { dealerId: true },
      });
      expect(bidQueue.add).toHaveBeenCalledWith(
        'place-bid',
        expect.objectContaining({ dealerId: 'dealer-account' }),
        expect.anything(),
      );
    });

    it('propagates an unavailable queue instead of silently dropping the bid', async () => {
      bidQueue.client = Promise.resolve({
        ping: jest.fn().mockRejectedValue(new Error('redis down')),
      }) as never;

      await expect(
        service.enqueueBid({
          accountId: 'account-1',
          vehicleId: 'vehicle-1',
          amount: 100,
          actor: actor(Role.DEALER),
        }),
      ).rejects.toThrow('redis down');
      expect(bidQueue.add).not.toHaveBeenCalled();
    });
  });

  describe('enqueueSync', () => {
    it('queues a retryable sync job with a deterministic id', async () => {
      syncQueue.getJob.mockResolvedValue(null);
      syncQueue.add.mockResolvedValue(createJob({ id: 'sync-account-1' }));

      await expect(
        service.enqueueSync({ accountId: 'account-1', actor: actor(Role.ADMIN), source: 'manual' }),
      ).resolves.toEqual({
        jobId: 'sync-account-1',
        status: 'queued',
        message: 'Auction sync queued for processing',
      });

      expect(syncQueue.add).toHaveBeenCalledWith(
        'sync-account',
        expect.objectContaining({ accountId: 'account-1', actorId: 'actor-1', source: 'manual' }),
        expect.objectContaining({ jobId: 'sync-account-1', attempts: 3 }),
      );
    });

    it.each(['waiting', 'delayed', 'prioritized', 'paused', 'waiting-children'])(
      'reports an existing %s job as queued without adding another',
      async (state) => {
        syncQueue.getJob.mockResolvedValue(
          createJob({ id: 'sync-account-1', getState: jest.fn().mockResolvedValue(state) }),
        );

        await expect(
          service.enqueueSync({ accountId: 'account-1', actor: actor(Role.ADMIN), source: 'cron' }),
        ).resolves.toEqual({
          jobId: 'sync-account-1',
          status: 'queued',
          message: 'Auction sync already queued or in progress',
        });
        expect(syncQueue.add).not.toHaveBeenCalled();
      },
    );

    it('reports an active job as active', async () => {
      syncQueue.getJob.mockResolvedValue(
        createJob({ id: 'sync-account-1', getState: jest.fn().mockResolvedValue('active') }),
      );

      const result = await service.enqueueSync({
        accountId: 'account-1',
        actor: actor(Role.ADMIN),
        source: 'cron',
      });

      expect(result.status).toBe('active');
      expect(syncQueue.add).not.toHaveBeenCalled();
    });

    it.each(['completed', 'failed'])(
      'removes a finished %s job before re-queueing',
      async (state) => {
        const existing = createJob({
          id: 'sync-account-1',
          getState: jest.fn().mockResolvedValue(state),
        });
        syncQueue.getJob.mockResolvedValue(existing);
        syncQueue.add.mockResolvedValue(createJob({ id: 'sync-account-1' }));

        await service.enqueueSync({
          accountId: 'account-1',
          actor: actor(Role.ADMIN),
          source: 'manual',
        });

        expect(existing.remove).toHaveBeenCalled();
        expect(syncQueue.add).toHaveBeenCalled();
      },
    );
  });

  describe('job status access control', () => {
    it('returns null for an unknown job', async () => {
      bidQueue.getJob.mockResolvedValue(undefined);

      await expect(service.getBidJobStatus('missing')).resolves.toBeNull();
    });

    it('allows anonymous lookups by job id', async () => {
      bidQueue.getJob.mockResolvedValue(createJob());

      await expect(service.getBidJobStatus('job-1')).resolves.toMatchObject({
        jobId: 'job-1',
        status: 'waiting',
      });
    });

    it('always allows admins', async () => {
      bidQueue.getJob.mockResolvedValue(createJob());

      await expect(
        service.getBidJobStatus('job-1', actor(Role.ADMIN, 'admin-1')),
      ).resolves.toBeTruthy();
    });

    it('allows the actor who created the job', async () => {
      bidQueue.getJob.mockResolvedValue(createJob());

      await expect(service.getBidJobStatus('job-1', actor(Role.CUSTOMER))).resolves.toBeTruthy();
    });

    it('allows a dealer owning the job dealer', async () => {
      bidQueue.getJob.mockResolvedValue(createJob());
      prisma.dealer.findFirst.mockResolvedValue({ id: 'dealer-1' });

      await expect(
        service.getBidJobStatus('job-1', actor(Role.DEALER, 'other')),
      ).resolves.toBeTruthy();
      expect(prisma.dealer.findFirst).toHaveBeenCalledWith({
        where: { id: 'dealer-1', ownerId: 'other' },
        select: { id: true },
      });
    });

    it('rejects unrelated actors', async () => {
      bidQueue.getJob.mockResolvedValue(createJob());

      await expect(
        service.getBidJobStatus('job-1', actor(Role.DEALER, 'other')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.dealer.findFirst).toHaveBeenCalled();
    });
  });

  describe('listFailedJobs', () => {
    it('merges both queues, newest first, limited to the requested count', async () => {
      syncQueue.getJobs.mockResolvedValue([
        createJob({
          id: 'sync-old',
          name: 'sync-account',
          finishedOn: 100,
          getState: jest.fn().mockResolvedValue('failed'),
        }),
      ]);
      bidQueue.getJobs.mockResolvedValue([
        createJob({
          id: 'bid-new',
          finishedOn: 300,
          getState: jest.fn().mockResolvedValue('failed'),
        }),
        createJob({
          id: 'bid-mid',
          processedOn: 200,
          getState: jest.fn().mockResolvedValue('failed'),
        }),
      ]);

      const result = await service.listFailedJobs({ limit: 2 });

      expect(result.map((job) => job.jobId)).toEqual(['bid-new', 'bid-mid']);
      expect(result[0]).toMatchObject({
        queue: 'bid',
        status: 'failed',
        attemptsMade: 0,
        attemptsConfigured: 1,
        failedReason: null,
      });
    });

    it('queries only the requested queue type', async () => {
      bidQueue.getJobs.mockResolvedValue([]);

      await service.listFailedJobs({ type: 'bid', limit: 5 });

      expect(bidQueue.getJobs).toHaveBeenCalledWith(['failed'], 0, 4, true);
      expect(syncQueue.getJobs).not.toHaveBeenCalled();
    });
  });

  describe('retrySyncJob', () => {
    it('throws when the job does not exist', async () => {
      syncQueue.getJob.mockResolvedValue(null);

      await expect(service.retrySyncJob('missing')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to retry a job that has not failed', async () => {
      syncQueue.getJob.mockResolvedValue(
        createJob({ getState: jest.fn().mockResolvedValue('completed') }),
      );

      await expect(service.retrySyncJob('job-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('retries a failed job and returns its refreshed status', async () => {
      const job = createJob({
        getState: jest.fn().mockResolvedValueOnce('failed').mockResolvedValue('waiting'),
      });
      syncQueue.getJob.mockResolvedValue(job);

      await expect(service.retrySyncJob('job-1')).resolves.toMatchObject({
        jobId: 'job-1',
        status: 'waiting',
      });
      expect(job.retry).toHaveBeenCalled();
    });
  });
});
