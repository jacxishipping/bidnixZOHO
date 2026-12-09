import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import type { AuthUser } from '../../../common/interfaces/auth-user.interface';

import { runCopartAccountAutomation } from './copart-run';
import type { CopartRunContext } from './copart-run';
import { safeCaptureScreenshot } from './copart-page-actions';
import { collectAndPersistAccountSnapshot } from './copart-snapshot-collection';

jest.mock('./copart-page-actions', () => ({
  safeCaptureScreenshot: jest.fn(),
  ERROR_SCREENSHOT_PREFIX: 'error-copart',
}));
jest.mock('./copart-snapshot-collection', () => ({
  collectAndPersistAccountSnapshot: jest.fn(),
}));

const account = {
  id: 'account-1',
  dealerId: 'dealer-1',
  platform: 'copart',
  status: 'connected',
  email: 'dealer@example.com',
  password: 'secret',
};

const actor = {
  id: 'user-1',
  email: 'dealer@example.com',
} as unknown as AuthUser;

const snapshotDetails = {
  platform: 'copart',
  authenticated: true,
  usedCachedSession: true,
  extractedData: 'snapshot ok',
  currentUrl: 'https://www.copart.com/auctionDashboard',
  checkedAt: '2026-07-19T00:00:00.000Z',
  cookieExpiresAt: null,
  loginMode: 'cached',
};

function createContext(overrides: Record<string, unknown> = {}) {
  const close = jest.fn().mockResolvedValue(undefined);
  const stopHeartbeat = jest.fn();
  const page = { url: jest.fn().mockReturnValue('https://www.copart.com/auctionDashboard') };
  const context = {
    auctionAccountsService: {
      getAutomationAccount: jest.fn().mockResolvedValue(account),
      updateRunMetadata: jest.fn().mockResolvedValue(undefined),
      clearSessionState: jest.fn().mockResolvedValue(undefined),
    },
    logger: { warn: jest.fn() },
    acquireSyncLock: jest.fn().mockResolvedValue({ owner: 'owner-1', lockValue: 'lock-1' }),
    startSyncLockHeartbeat: jest.fn().mockReturnValue(stopHeartbeat),
    releaseSyncLock: jest.fn().mockResolvedValue(undefined),
    createAuthenticatedSession: jest.fn().mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    }),
    snapshotCollectionContext: jest.fn().mockReturnValue({}),
    sleep: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  return {
    context: context as unknown as CopartRunContext & typeof context,
    close,
    stopHeartbeat,
    page,
  };
}

describe('runCopartAccountAutomation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects accounts that are not Copart accounts', async () => {
    const { context } = createContext();
    context.auctionAccountsService.getAutomationAccount.mockResolvedValue({
      ...account,
      platform: 'iaai',
    });

    await expect(runCopartAccountAutomation(context, 'account-1', actor)).rejects.toThrow(
      BadRequestException,
    );
    expect(context.acquireSyncLock).not.toHaveBeenCalled();
  });

  it('rejects when another sync already holds the account lock', async () => {
    const { context } = createContext();
    context.acquireSyncLock.mockResolvedValue(null);

    await expect(runCopartAccountAutomation(context, 'account-1', actor)).rejects.toThrow(
      ConflictException,
    );
    expect(context.createAuthenticatedSession).not.toHaveBeenCalled();
  });

  it('stores session metadata for a login-only run', async () => {
    const { context, close, stopHeartbeat, page } = createContext();

    const result = await runCopartAccountAutomation(context, 'account-1', actor, {
      loginOnly: true,
    });

    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({ lastRunStatus: 'success', lastRunAt: expect.any(Date) }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        accountId: 'account-1',
        authenticated: true,
        usedCachedSession: true,
        currentUrl: page.url(),
        lastRunStatus: 'success',
      }),
    );
    expect(collectAndPersistAccountSnapshot).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(stopHeartbeat).toHaveBeenCalled();
    expect(context.releaseSyncLock).toHaveBeenCalledWith('account-1', 'lock-1');
  });

  it('collects and persists the snapshot for a full run', async () => {
    const { context, close } = createContext();
    (collectAndPersistAccountSnapshot as jest.Mock).mockResolvedValue({
      extractedData: 'snapshot ok',
      details: snapshotDetails,
    });

    const result = await runCopartAccountAutomation(context, 'account-1', actor);

    expect(collectAndPersistAccountSnapshot).toHaveBeenCalledWith(
      {},
      account,
      expect.anything(),
      expect.objectContaining({
        syncVehiclesAndBids: true,
        includeHistoricalData: true,
        linkedByUserId: 'user-1',
        linkedByUserEmail: 'dealer@example.com',
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        extractedData: 'snapshot ok',
        checkedAt: snapshotDetails.checkedAt,
        lastRunStatus: 'success',
      }),
    );
    expect(close).toHaveBeenCalled();
  });

  it('retries a failed attempt, clears the cached session and backs off', async () => {
    const { context, close } = createContext();
    (collectAndPersistAccountSnapshot as jest.Mock)
      .mockRejectedValueOnce(new Error('navigation failed'))
      .mockResolvedValueOnce({ extractedData: 'snapshot ok', details: snapshotDetails });

    const result = await runCopartAccountAutomation(context, 'account-1', actor);

    expect(context.auctionAccountsService.clearSessionState).toHaveBeenCalledWith('account-1');
    expect(context.sleep).toHaveBeenCalledWith(10000);
    expect(context.logger.warn).toHaveBeenCalledWith(expect.stringContaining('attempt 1/3 failed'));
    expect(safeCaptureScreenshot).toHaveBeenCalledTimes(1);
    expect(result.lastRunStatus).toBe('success');
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('records the failure and releases the lock after exhausting retries', async () => {
    const { context, close, stopHeartbeat } = createContext();
    (collectAndPersistAccountSnapshot as jest.Mock).mockRejectedValue(new Error('copart down'));

    await expect(runCopartAccountAutomation(context, 'account-1', actor)).rejects.toThrow(
      InternalServerErrorException,
    );

    expect(context.sleep).toHaveBeenNthCalledWith(1, 10000);
    expect(context.sleep).toHaveBeenNthCalledWith(2, 20000);
    expect(context.auctionAccountsService.updateRunMetadata).toHaveBeenCalledWith(
      'account-1',
      expect.objectContaining({
        lastRunStatus: 'failed',
        lastExtractedValue: 'copart down',
        lastRunDetails: expect.objectContaining({ authenticated: false }),
      }),
    );
    expect(safeCaptureScreenshot).toHaveBeenCalledTimes(3);
    expect(close).toHaveBeenCalledTimes(3);
    expect(stopHeartbeat).toHaveBeenCalled();
    expect(context.releaseSyncLock).toHaveBeenCalledWith('account-1', 'lock-1');
  });
});
