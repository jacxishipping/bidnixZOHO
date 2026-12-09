import { Logger } from '@nestjs/common';
import type { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';

import type { AppConfigService } from '../../config/app-config.service';
import type { PrismaService } from '../../database/prisma.service';
import type { QueueService } from '../queue/queue.service';

import { AuctionCronService } from './auction-cron.service';

jest.mock('cron', () => ({
  CronJob: { from: jest.fn((options: unknown) => ({ options })) },
}));

const actor = (id: string, role = 'dealer_admin') => ({ id, email: `${id}@example.com`, role });

const account = (overrides: Record<string, unknown> = {}) => ({
  id: 'acct-1',
  dealerId: 'dealer-1',
  dealer: { owner: actor('owner-1'), brokers: [] },
  ...overrides,
});

describe('AuctionCronService', () => {
  let config: { auctionSyncEnabled: boolean; auctionSyncCron: string };
  let prisma: { auctionAccount: { findMany: jest.Mock } };
  let queueService: { enqueueSync: jest.Mock };
  let schedulerRegistry: { addCronJob: jest.Mock };
  let service: AuctionCronService;
  const originalSchedulerEnabled = process.env.SCHEDULER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    config = { auctionSyncEnabled: true, auctionSyncCron: '*/5 * * * *' };
    prisma = { auctionAccount: { findMany: jest.fn().mockResolvedValue([]) } };
    queueService = { enqueueSync: jest.fn().mockResolvedValue(undefined) };
    schedulerRegistry = { addCronJob: jest.fn() };
    service = new AuctionCronService(
      config as unknown as AppConfigService,
      prisma as unknown as PrismaService,
      queueService as unknown as QueueService,
      schedulerRegistry as unknown as SchedulerRegistry,
    );
    delete process.env.SCHEDULER_ENABLED;
  });

  afterEach(() => {
    if (originalSchedulerEnabled === undefined) delete process.env.SCHEDULER_ENABLED;
    else process.env.SCHEDULER_ENABLED = originalSchedulerEnabled;
    jest.restoreAllMocks();
  });

  describe('onModuleInit', () => {
    it('registers the cron job when sync is enabled', () => {
      service.onModuleInit();

      expect(CronJob.from).toHaveBeenCalledWith(
        expect.objectContaining({ cronTime: '*/5 * * * *', start: true }),
      );
      expect(schedulerRegistry.addCronJob).toHaveBeenCalledWith('auction-sync', expect.anything());
    });

    it('wires the cron tick to a sync run', async () => {
      const syncSpy = jest.spyOn(service, 'syncAllActiveAccounts').mockResolvedValue(undefined);

      service.onModuleInit();
      const options = (CronJob.from as jest.Mock).mock.calls[0][0] as { onTick: () => void };
      options.onTick();
      await Promise.resolve();

      expect(syncSpy).toHaveBeenCalledTimes(1);
      expect(schedulerRegistry.addCronJob).toHaveBeenCalled();
    });

    it('does nothing when SCHEDULER_ENABLED is false', () => {
      process.env.SCHEDULER_ENABLED = 'false';

      service.onModuleInit();

      expect(CronJob.from).not.toHaveBeenCalled();
      expect(schedulerRegistry.addCronJob).not.toHaveBeenCalled();
    });

    it('does nothing when auction sync is disabled in config', () => {
      config.auctionSyncEnabled = false;

      service.onModuleInit();

      expect(CronJob.from).not.toHaveBeenCalled();
      expect(schedulerRegistry.addCronJob).not.toHaveBeenCalled();
    });
  });

  describe('syncAllActiveAccounts', () => {
    it('queries only active, non-deleted Copart accounts', async () => {
      await service.syncAllActiveAccounts();

      expect(prisma.auctionAccount.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'active', deletedAt: null, platform: 'copart' },
        }),
      );
      expect(queueService.enqueueSync).not.toHaveBeenCalled();
    });

    it('enqueues a cron sync using the dealer owner as actor', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([account()]);

      await service.syncAllActiveAccounts();

      expect(queueService.enqueueSync).toHaveBeenCalledWith({
        accountId: 'acct-1',
        actor: { id: 'owner-1', email: 'owner-1@example.com', role: 'dealer_admin' },
        source: 'cron',
      });
    });

    it('falls back to the first broker when the dealer has no owner', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([
        account({
          dealer: { owner: null, brokers: [{ user: actor('broker-1', 'broker') }] },
        }),
      ]);

      await service.syncAllActiveAccounts();

      expect(queueService.enqueueSync).toHaveBeenCalledWith(
        expect.objectContaining({
          actor: { id: 'broker-1', email: 'broker-1@example.com', role: 'broker' },
        }),
      );
    });

    it('skips accounts without an owner or broker', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([
        account({ dealer: { owner: null, brokers: [] } }),
      ]);

      await service.syncAllActiveAccounts();

      expect(queueService.enqueueSync).not.toHaveBeenCalled();
    });

    it('continues after an enqueue failure and logs the reason', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([account(), account({ id: 'acct-2' })]);
      queueService.enqueueSync
        .mockRejectedValueOnce(new Error('redis down'))
        .mockResolvedValueOnce(undefined);

      await service.syncAllActiveAccounts();

      expect(queueService.enqueueSync).toHaveBeenCalledTimes(2);
      expect(Logger.prototype.error).toHaveBeenCalledWith(expect.stringContaining('redis down'));
    });

    it('logs non-Error rejection reasons', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([account()]);
      queueService.enqueueSync.mockRejectedValueOnce('queue unavailable');

      await expect(service.syncAllActiveAccounts()).resolves.toBeUndefined();

      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('queue unavailable'),
      );
    });
  });
});
