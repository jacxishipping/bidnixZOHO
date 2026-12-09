import type { Job } from 'bullmq';

import { CopartBidProcessor } from './copart-bid.processor';
import type { CopartBidJobData } from './queue.constants';

const jobData: CopartBidJobData = {
  accountId: 'account-1',
  vehicleId: 'vehicle-1',
  lotNumber: '12345678',
  amount: 1500,
  actorId: 'actor-1',
  actorEmail: 'dealer@example.com',
  actorRole: 'dealer',
  dealerId: 'dealer-1',
};

const createJob = (overrides: Partial<Job<CopartBidJobData>> = {}) =>
  ({
    id: 'job-1',
    data: jobData,
    attemptsMade: 0,
    opts: { attempts: 3 },
    ...overrides,
  }) as unknown as Job<CopartBidJobData>;

describe('CopartBidProcessor', () => {
  const copartSession = { placeBidForActor: jest.fn() };
  const gateway = { emitBidJobProgress: jest.fn(), emitCopartBidResult: jest.fn() };
  const notifications = { createAlert: jest.fn() };
  let processor: CopartBidProcessor;

  beforeEach(() => {
    jest.clearAllMocks();
    processor = new CopartBidProcessor(
      copartSession as never,
      gateway as never,
      notifications as never,
    );
  });

  describe('process', () => {
    it('places the bid, streams progress and publishes the result', async () => {
      const result = {
        remoteAccepted: true,
        message: 'Bid accepted',
        diagnostics: [{ step: 'login', status: 'ok', message: 'logged in', raw: 'ignore me' }],
      };
      copartSession.placeBidForActor.mockResolvedValue(result);

      await expect(processor.process(createJob())).resolves.toBe(result);

      expect(copartSession.placeBidForActor).toHaveBeenCalledWith(
        { accountId: 'account-1', vehicleId: 'vehicle-1', lotNumber: '12345678', amount: 1500 },
        { id: 'actor-1', email: 'dealer@example.com', role: 'dealer' },
      );
      expect(gateway.emitBidJobProgress).toHaveBeenNthCalledWith(
        1,
        'dealer-1',
        'actor-1',
        expect.objectContaining({ jobId: 'job-1', type: 'bid', status: 'active' }),
      );
      expect(gateway.emitCopartBidResult).toHaveBeenCalledWith('dealer-1', 'actor-1', {
        jobId: 'job-1',
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: '12345678',
        amount: 1500,
        accepted: true,
        message: 'Bid accepted',
        diagnostics: [{ step: 'login', status: 'ok', message: 'logged in' }],
      });
      expect(gateway.emitBidJobProgress).toHaveBeenNthCalledWith(
        2,
        'dealer-1',
        'actor-1',
        expect.objectContaining({ status: 'completed', message: 'Bid $1500 accepted' }),
      );
    });

    it('reports a rejected bid as completed with the rejection reason', async () => {
      copartSession.placeBidForActor.mockResolvedValue({
        remoteAccepted: false,
        message: 'Lot closed',
        diagnostics: undefined,
      });

      await processor.process(createJob());

      expect(gateway.emitCopartBidResult).toHaveBeenCalledWith(
        'dealer-1',
        'actor-1',
        expect.objectContaining({ accepted: false, diagnostics: undefined }),
      );
      expect(gateway.emitBidJobProgress).toHaveBeenLastCalledWith(
        'dealer-1',
        'actor-1',
        expect.objectContaining({ status: 'completed', message: 'Bid rejected: Lot closed' }),
      );
    });

    it('marks the job as failed and rethrows when placing the bid throws', async () => {
      copartSession.placeBidForActor.mockRejectedValue(new Error('session expired'));

      await expect(processor.process(createJob())).rejects.toThrow('session expired');

      expect(gateway.emitBidJobProgress).toHaveBeenLastCalledWith(
        'dealer-1',
        'actor-1',
        expect.objectContaining({ status: 'failed', message: 'session expired' }),
      );
      expect(gateway.emitCopartBidResult).not.toHaveBeenCalled();
    });

    it('falls back to a generic message for non-Error failures', async () => {
      copartSession.placeBidForActor.mockRejectedValue('boom');

      await expect(processor.process(createJob())).rejects.toBe('boom');

      expect(gateway.emitBidJobProgress).toHaveBeenLastCalledWith(
        'dealer-1',
        'actor-1',
        expect.objectContaining({ status: 'failed', message: 'Unknown error' }),
      );
    });
  });

  describe('onFailed', () => {
    it('does nothing while retries remain', async () => {
      await processor.onFailed(
        createJob({ attemptsMade: 1, opts: { attempts: 3 } as never }),
        new Error('x'),
      );

      expect(notifications.createAlert).not.toHaveBeenCalled();
    });

    it('raises a system alert once all attempts are exhausted', async () => {
      await processor.onFailed(
        createJob({ attemptsMade: 3, opts: { attempts: 3 } as never }),
        new Error('timeout'),
      );

      expect(notifications.createAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'actor-1',
          type: 'system_alert',
          title: 'Bid Placement Failed',
          body: expect.stringContaining('timeout'),
          data: expect.objectContaining({
            jobId: 'job-1',
            accountId: 'account-1',
            amount: 1500,
            error: 'timeout',
          }),
        }),
      );
    });

    it('treats a job without a retry budget as permanently failed', async () => {
      await processor.onFailed(createJob({ attemptsMade: 1, opts: {} as never }), new Error('x'));

      expect(notifications.createAlert).toHaveBeenCalled();
    });

    it('swallows notification errors', async () => {
      notifications.createAlert.mockRejectedValueOnce(new Error('notification down'));

      await expect(
        processor.onFailed(
          createJob({ attemptsMade: 3, opts: { attempts: 3 } as never }),
          new Error('x'),
        ),
      ).resolves.toBeUndefined();
    });
  });
});
