import { EmailOutboxStatus, Role, UserStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import type { AuctionAccountsService } from '../auction-accounts/auction-accounts.service';
import type { QueueService } from '../queue/queue.service';

import { AdminOperationsService } from './admin-operations.service';

const HOUR_MS = 60 * 60 * 1000;

const createAccount = (overrides: Record<string, unknown> = {}) => ({
  id: 'account-1',
  dealerId: 'dealer-1',
  platform: 'copart',
  status: 'active',
  lastRunStatus: 'success',
  lastRunAt: new Date('2026-01-01T00:00:00Z'),
  lastSessionExpiresAt: null,
  lastRunDetails: null,
  lastExtractedValue: null,
  dealer: { name: 'Dealer One' },
  accessGrants: [{ id: 'grant-1' }],
  ...overrides,
});

describe('AdminOperationsService', () => {
  const prisma = {
    emailOutbox: { count: jest.fn() },
    user: { count: jest.fn() },
    auctionAccount: { findMany: jest.fn() },
  };
  const queueService = { listFailedJobs: jest.fn(), retrySyncJob: jest.fn() };
  const auctionAccountsService = {
    parseAuctionRunDetails: jest.fn(),
    getAutomationAccountById: jest.fn(),
  };
  let service: AdminOperationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.emailOutbox.count.mockResolvedValue(0);
    prisma.user.count.mockResolvedValue(0);
    prisma.auctionAccount.findMany.mockResolvedValue([]);
    queueService.listFailedJobs.mockResolvedValue([]);
    auctionAccountsService.parseAuctionRunDetails.mockReturnValue(null);
    auctionAccountsService.getAutomationAccountById.mockResolvedValue({
      email: 'copart@example.com',
    });
    service = new AdminOperationsService(
      prisma as unknown as PrismaService,
      queueService as unknown as QueueService,
      auctionAccountsService as unknown as AuctionAccountsService,
    );
  });

  describe('listFailedJobs', () => {
    it('slices the queue results into the requested page', async () => {
      const jobs = [{ jobId: 'a' }, { jobId: 'b' }, { jobId: 'c' }];
      queueService.listFailedJobs.mockResolvedValue(jobs);

      await expect(service.listFailedJobs({ limit: 2, offset: 1 })).resolves.toEqual({
        data: [{ jobId: 'b' }, { jobId: 'c' }],
        total: 3,
        limit: 2,
        offset: 1,
      });
      expect(queueService.listFailedJobs).toHaveBeenCalledWith({ type: undefined, limit: 3 });
    });

    it('never asks the queue for more than 100 jobs', async () => {
      await service.listFailedJobs({ limit: 100, offset: 50 });

      expect(queueService.listFailedJobs).toHaveBeenCalledWith({ type: undefined, limit: 100 });
    });

    it('uses the default page size when none is given', async () => {
      await service.listFailedJobs({});

      expect(queueService.listFailedJobs).toHaveBeenCalledWith({ type: undefined, limit: 10 });
    });

    it('passes the queue type filter through', async () => {
      await service.listFailedJobs({ type: 'bid' });

      expect(queueService.listFailedJobs).toHaveBeenCalledWith({ type: 'bid', limit: 10 });
    });
  });

  it('delegates sync retries to the queue', async () => {
    queueService.retrySyncJob.mockResolvedValue({ jobId: 'sync-1' });

    await expect(service.retrySyncJob('sync-1')).resolves.toEqual({ jobId: 'sync-1' });
    expect(queueService.retrySyncJob).toHaveBeenCalledWith('sync-1');
  });

  describe('getSecurityPosture', () => {
    it('summarises email, user and MFA counts', async () => {
      prisma.emailOutbox.count
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1);
      prisma.user.count
        .mockResolvedValueOnce(4)
        .mockResolvedValueOnce(5)
        .mockResolvedValueOnce(6)
        .mockResolvedValueOnce(2);

      await expect(service.getSecurityPosture()).resolves.toEqual({
        email: { pending: 3, retrying: 2, exhausted: 1 },
        users: { suspended: 4, archived: 5 },
        mfa: { eligible: 6, enabled: 2 },
      });
    });

    it('only counts privileged users for MFA eligibility', async () => {
      await service.getSecurityPosture();

      expect(prisma.user.count).toHaveBeenNthCalledWith(3, {
        where: { role: { in: [Role.admin, Role.dealer] }, status: UserStatus.active },
      });
      expect(prisma.user.count).toHaveBeenNthCalledWith(4, {
        where: {
          role: { in: [Role.admin, Role.dealer] },
          status: UserStatus.active,
          mfaEnabledAt: { not: null },
        },
      });
      expect(prisma.emailOutbox.count).toHaveBeenNthCalledWith(2, {
        where: { status: EmailOutboxStatus.failed, attempts: { lt: 6 } },
      });
    });
  });

  describe('listAuctionAccountHealth', () => {
    const actor = { id: 'admin-1', email: 'admin@example.com', role: Role.admin } as never;

    it('derives a health state per account', async () => {
      const now = Date.now();
      prisma.auctionAccount.findMany.mockResolvedValue([
        createAccount({ id: 'healthy' }),
        createAccount({ id: 'failed', lastRunStatus: 'failed' }),
        createAccount({ id: 'inactive', status: 'error' }),
        createAccount({
          id: 'expired',
          lastSessionExpiresAt: new Date(now - HOUR_MS),
        }),
        createAccount({
          id: 'expiring',
          lastSessionExpiresAt: new Date(now + HOUR_MS),
        }),
      ]);

      const result = await service.listAuctionAccountHealth({}, actor);

      expect(result.data.map((item) => [item.id, item.healthState])).toEqual([
        ['healthy', 'healthy'],
        ['failed', 'failed'],
        ['inactive', 'inactive'],
        ['expired', 'attention'],
        ['expiring', 'attention'],
      ]);
      expect(result.total).toBe(5);
      expect(result.data[0]).toMatchObject({
        dealerName: 'Dealer One',
        accountEmail: 'copart@example.com',
        accessGrantCount: 1,
        checkedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('filters to failed and attention accounts when asked', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([
        createAccount({ id: 'healthy' }),
        createAccount({ id: 'failed', lastRunStatus: 'failed' }),
      ]);

      const result = await service.listAuctionAccountHealth({ failedOnly: true }, actor);

      expect(result.data.map((item) => item.id)).toEqual(['failed']);
      expect(result.total).toBe(1);
    });

    it('prefers parsed run details over the stored columns', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([createAccount()]);
      auctionAccountsService.parseAuctionRunDetails.mockReturnValue({
        checkedAt: '2026-02-02T00:00:00.000Z',
        cookieExpiresAt: '2026-02-03T00:00:00.000Z',
        loginMode: 'cached',
        accountName: 'Main',
        extractedData: 'lot 42',
      });

      const [item] = (await service.listAuctionAccountHealth({}, actor)).data;

      expect(item).toMatchObject({
        checkedAt: '2026-02-02T00:00:00.000Z',
        cookieExpiresAt: '2026-02-03T00:00:00.000Z',
        loginMode: 'cached',
        accountName: 'Main',
        extractedData: 'lot 42',
      });
    });

    it('falls back to the last extracted value when details are missing', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([
        createAccount({ lastExtractedValue: 'fallback' }),
      ]);

      const [item] = (await service.listAuctionAccountHealth({}, actor)).data;

      expect(item.extractedData).toBe('fallback');
      expect(item.loginMode).toBeNull();
    });

    it('excludes soft-deleted accounts and applies the filters', async () => {
      await service.listAuctionAccountHealth({ dealerId: 'dealer-1', platform: 'copart' }, actor);

      expect(prisma.auctionAccount.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deletedAt: null, dealerId: 'dealer-1', platform: 'copart' },
          take: 100,
        }),
      );
    });

    it('paginates the mapped accounts', async () => {
      prisma.auctionAccount.findMany.mockResolvedValue([
        createAccount({ id: 'a' }),
        createAccount({ id: 'b' }),
        createAccount({ id: 'c' }),
      ]);

      const result = await service.listAuctionAccountHealth({ limit: 1, offset: 1 }, actor);

      expect(result.data.map((item) => item.id)).toEqual(['b']);
      expect(result).toMatchObject({ total: 3, limit: 1, offset: 1 });
    });
  });
});
