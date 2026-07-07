import { NotFoundException } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';

import { Role } from '../../common/enums/role.enum';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { LiveBiddingGateway } from '../live-bidding/live-bidding.gateway';
import { NotificationsService } from '../notifications/notifications.service';

import { AuctionSyncProcessor } from './auction-sync.processor';

describe('AuctionSyncProcessor', () => {
  let copartSession: { runForAccount: jest.Mock };
  let liveBiddingGateway: { emitJobProgress: jest.Mock; emitAuctionSyncComplete: jest.Mock };
  let notificationsService: { createAlert: jest.Mock };
  let processor: AuctionSyncProcessor;

  beforeEach(() => {
    copartSession = {
      runForAccount: jest.fn(),
    };

    liveBiddingGateway = {
      emitJobProgress: jest.fn(),
      emitAuctionSyncComplete: jest.fn(),
    };

    notificationsService = {
      createAlert: jest.fn(),
    };

    processor = new AuctionSyncProcessor(
      copartSession as unknown as CopartSessionService,
      liveBiddingGateway as unknown as LiveBiddingGateway,
      notificationsService as unknown as NotificationsService,
    );
  });

  it('marks missing auction accounts as unrecoverable', async () => {
    copartSession.runForAccount.mockRejectedValue(
      new NotFoundException('Auction account not found'),
    );

    const job = {
      id: 'sync-job-1',
      data: {
        accountId: 'account-1',
        actorId: 'user-1',
        actorEmail: 'user@example.com',
        actorRole: Role.DEALER,
        dealerId: 'dealer-1',
        source: 'cron',
      },
    };

    await expect(processor.process(job as any)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(liveBiddingGateway.emitJobProgress).toHaveBeenLastCalledWith(
      'dealer-1',
      expect.objectContaining({
        jobId: 'sync-job-1',
        status: 'failed',
        message: 'Auction account not found',
      }),
    );
  });

  it('does not notify for stale missing-account jobs', async () => {
    const job = {
      id: 'sync-job-1',
      attemptsMade: 1,
      opts: { attempts: 3 },
      data: {
        accountId: 'account-1',
        actorId: 'user-1',
      },
    };

    await processor.onFailed(job as any, new UnrecoverableError('Auction account not found'));

    expect(notificationsService.createAlert).not.toHaveBeenCalled();
  });

  it('does not notify for in-progress sync jobs that are dropped', async () => {
    const job = {
      id: 'sync-job-2',
      attemptsMade: 1,
      opts: { attempts: 3 },
      data: {
        accountId: 'account-2',
        actorId: 'user-2',
      },
    };

    await processor.onFailed(
      job as any,
      new UnrecoverableError('Auction account sync already in progress'),
    );

    expect(notificationsService.createAlert).not.toHaveBeenCalled();
  });
});
