import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';

import { AuthUser } from '../../../common/interfaces/auth-user.interface';
import {
  AuctionAccountsService,
  AuctionAutomationAccount,
  AuctionRunDetails,
} from '../auction-accounts.service';
import type { AuthenticatedCopartSession } from './copart-authenticated-session';
import { ERROR_SCREENSHOT_PREFIX, safeCaptureScreenshot } from './copart-page-actions';
import {
  collectAndPersistAccountSnapshot,
  CopartSnapshotCollectionContext,
} from './copart-snapshot-collection';

export type CopartRunResult = {
  accountId: string;
  platform: 'copart';
  authenticated: boolean;
  usedCachedSession: boolean;
  extractedData: string;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  lastRunStatus: string;
  details: AuctionRunDetails;
};

export type CopartSyncLockLease = {
  owner: string;
  lockValue: string;
};

export type CopartRunOptions = {
  syncVehiclesAndBids?: boolean;
  includeHistoricalData?: boolean;
  loginOnly?: boolean;
};

export type CopartRunContext = {
  auctionAccountsService: Pick<
    AuctionAccountsService,
    'getAutomationAccount' | 'updateRunMetadata' | 'clearSessionState'
  >;
  logger: { warn: (message: string) => void };
  acquireSyncLock: (accountId: string, lockOwner: string) => Promise<CopartSyncLockLease | null>;
  startSyncLockHeartbeat: (accountId: string, lease: CopartSyncLockLease) => () => void;
  releaseSyncLock: (accountId: string, lockValue: string) => Promise<void>;
  createAuthenticatedSession: (
    account: AuctionAutomationAccount,
    options: { linkedByUser?: { id: string; email: string } },
  ) => Promise<AuthenticatedCopartSession>;
  snapshotCollectionContext: () => CopartSnapshotCollectionContext;
  sleep?: (ms: number) => Promise<void>;
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runCopartAccountAutomation(
  context: CopartRunContext,
  id: string,
  actor: AuthUser,
  options: CopartRunOptions = {},
): Promise<CopartRunResult> {
  const sleep = context.sleep ?? defaultSleep;
  const account = await context.auctionAccountsService.getAutomationAccount(id, actor);

  if (account.platform !== 'copart') {
    throw new BadRequestException('Copart automation is only available for Copart accounts');
  }

  const lockOwner = `${account.id}:${actor.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  const lockLease = await context.acquireSyncLock(account.id, lockOwner);

  if (!lockLease) {
    throw new ConflictException('Auction account sync already in progress');
  }

  const stopSyncLockHeartbeat = context.startSyncLockHeartbeat(account.id, lockLease);

  const maxRetries = 3;
  let lastError: Error | null = null;

  try {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const startedAt = new Date();
      let session: AuthenticatedCopartSession | null = null;

      try {
        session = await context.createAuthenticatedSession(account, {
          linkedByUser: { id: actor.id, email: actor.email },
        });

        if (options.loginOnly) {
          const checkedAt = new Date().toISOString();
          const details: AuctionRunDetails = {
            platform: 'copart',
            authenticated: true,
            usedCachedSession: session.usedCachedSession,
            extractedData: 'Copart account linked. Session credentials stored.',
            currentUrl: session.page.url(),
            checkedAt,
            cookieExpiresAt: session.cookieExpiresAt,
            loginMode: session.usedCachedSession ? 'cached' : 'fresh',
            linkedByUserId: actor.id,
            linkedByUserEmail: actor.email,
          };

          await context.auctionAccountsService.updateRunMetadata(account.id, {
            lastRunStatus: 'success',
            lastExtractedValue: details.extractedData,
            lastRunDetails: details,
            lastSessionExpiresAt: session.cookieExpiresAt
              ? new Date(session.cookieExpiresAt)
              : null,
            lastRunAt: startedAt,
          });

          return {
            accountId: account.id,
            platform: 'copart',
            authenticated: true,
            usedCachedSession: session.usedCachedSession,
            extractedData: details.extractedData,
            checkedAt,
            currentUrl: details.currentUrl,
            cookieExpiresAt: session.cookieExpiresAt,
            lastRunStatus: 'success',
            details,
          };
        }

        const snapshot = await collectAndPersistAccountSnapshot(
          context.snapshotCollectionContext(),
          account,
          session.page,
          {
            startedAt,
            usedCachedSession: session.usedCachedSession,
            cookieExpiresAt: session.cookieExpiresAt,
            syncVehiclesAndBids: options.syncVehiclesAndBids ?? true,
            includeHistoricalData: options.includeHistoricalData ?? true,
            linkedByUserId: actor.id,
            linkedByUserEmail: actor.email,
          },
        );

        return {
          accountId: account.id,
          platform: 'copart',
          authenticated: true,
          usedCachedSession: session.usedCachedSession,
          extractedData: snapshot.extractedData,
          checkedAt: snapshot.details.checkedAt,
          currentUrl: snapshot.details.currentUrl,
          cookieExpiresAt: session.cookieExpiresAt,
          lastRunStatus: 'success',
          details: snapshot.details,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        if (session?.page) {
          await safeCaptureScreenshot(session.page, `${ERROR_SCREENSHOT_PREFIX}-${Date.now()}.png`);
        }

        if (attempt < maxRetries) {
          const backoffMs = attempt * 10000;
          context.logger.warn(
            `runForAccount attempt ${attempt}/${maxRetries} failed for ${account.id}: ${lastError.message}. Retrying in ${backoffMs}ms…`,
          );

          if (session?.usedCachedSession) {
            await context.auctionAccountsService.clearSessionState(account.id);
          }

          await sleep(backoffMs);
        } else {
          const failureDetails: AuctionRunDetails = {
            platform: 'copart',
            authenticated: false,
            usedCachedSession: session?.usedCachedSession ?? false,
            extractedData: lastError.message,
            currentUrl: session?.page?.url?.() ?? 'unknown',
            checkedAt: new Date().toISOString(),
            cookieExpiresAt: session?.cookieExpiresAt ?? null,
            loginMode: session?.usedCachedSession ? 'cached' : 'fresh',
          };
          await context.auctionAccountsService.updateRunMetadata(account.id, {
            lastRunStatus: 'failed',
            lastExtractedValue: lastError.message,
            lastRunDetails: failureDetails,
            lastSessionExpiresAt: session?.cookieExpiresAt
              ? new Date(session.cookieExpiresAt)
              : null,
            lastRunAt: startedAt,
          });

          throw new InternalServerErrorException(lastError.message);
        }
      } finally {
        if (session?.browser) {
          try {
            await session.browser.close();
          } catch {
            /* ignore */
          }
        }
      }
    }
  } finally {
    stopSyncLockHeartbeat();
    await context.releaseSyncLock(account.id, lockLease.lockValue);
  }

  throw new InternalServerErrorException(lastError?.message ?? 'Unknown Copart automation error');
}
