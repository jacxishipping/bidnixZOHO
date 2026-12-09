import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { BidStatus } from '@prisma/client';
import type { Page } from 'puppeteer';

import { Role } from '../../../common/enums/role.enum';
import { AuthUser } from '../../../common/interfaces/auth-user.interface';
import { PrismaService } from '../../../database/prisma.service';
import {
  AuctionAccountsService,
  AuctionAutomationAccount,
  AuctionRunDetails,
  CopartBidDiagnosticEntry,
  CopartBidExecutionAudit,
} from '../auction-accounts.service';
import type { FinalizeCopartWebviewBidDto } from '../dto/finalize-copart-webview-bid.dto';
import type { AuthenticatedCopartSession } from './copart-authenticated-session';
import { randomDelay } from './copart-delay';
import { ERROR_SCREENSHOT_PREFIX, safeCaptureScreenshot } from './copart-page-actions';
import type { CopartBidExecutionResult } from './copart-place-bid';
import {
  collectAndPersistAccountSnapshot,
  CopartSnapshotCollectionContext,
} from './copart-snapshot-collection';

type TrackedBidVehicle = {
  id: string;
  brokerId: string;
  customerId: string;
  dealerId: string;
  lotNumber: string | null;
  sourceUrl: string | null;
};

export type CopartMobileBidFinalizationContext = {
  prisma: PrismaService;
  auctionAccountsService: Pick<
    AuctionAccountsService,
    'getAccessibleAutomationAccount' | 'parseAuctionRunDetails'
  >;
  resolveCopartWebviewTargetUrl: (targetUrl?: string | null, lotNumber?: string | null) => string;
  findTrackedVehicleForBid: (
    dealerId: string,
    auctionAccountId: string,
    vehicleId: string | undefined,
    lotNumber: string,
  ) => Promise<TrackedBidVehicle | null>;
  createAuthenticatedSession: (
    account: AuctionAutomationAccount,
    options: { linkedByUser?: { id: string; email: string } },
  ) => Promise<AuthenticatedCopartSession>;
  safeGoto: (
    page: Page,
    url: string,
    options: Record<string, unknown>,
    retries?: number,
  ) => Promise<unknown>;
  snapshotCollectionContext: () => CopartSnapshotCollectionContext;
  createOrReuseTrackedLocalBid: (params: {
    accountId: string;
    vehicleId: string;
    brokerId: string;
    customerId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
    enteredByUserId: string;
  }) => Promise<{ bidId: string; created: boolean }>;
  persistBidExecutionAudit: (
    account: AuctionAutomationAccount,
    details: AuctionRunDetails,
    audit: CopartBidExecutionAudit,
    startedAt: Date,
    cookieExpiresAt: string | null,
  ) => Promise<void>;
};

export async function finalizeSecureWebviewBid(
  context: CopartMobileBidFinalizationContext,
  dto: FinalizeCopartWebviewBidDto,
  actor: AuthUser,
): Promise<CopartBidExecutionResult> {
  const account = await context.auctionAccountsService.getAccessibleAutomationAccount(
    dto.accountId,
    actor,
  );

  if (account.platform !== 'copart') {
    throw new BadRequestException(
      'Secure mobile WebView bid reconciliation is only available for Copart accounts today',
    );
  }

  const lotNumber = dto.lotNumber.trim();
  const targetUrl = context.resolveCopartWebviewTargetUrl(dto.targetUrl, lotNumber);
  const vehicle = await context.findTrackedVehicleForBid(
    account.dealerId,
    account.id,
    dto.vehicleId,
    lotNumber,
  );

  if (!vehicle) {
    throw new BadRequestException(
      'This Copart lot is not linked to a tracked vehicle yet. Refresh the live lane before recording a bid from the secure auction view.',
    );
  }

  const actorBroker =
    actor.role === Role.BROKER
      ? await context.prisma.broker.findUnique({
          where: { userId: actor.id },
          select: { id: true, dealerId: true },
        })
      : null;

  if (actor.role === Role.BROKER && (!actorBroker || actorBroker.dealerId !== account.dealerId)) {
    throw new ForbiddenException('Broker profile not found for this Copart workspace');
  }

  const startedAt = new Date();
  const session = await context.createAuthenticatedSession(account, {
    linkedByUser: { id: actor.id, email: actor.email },
  });
  const diagnostics: CopartBidDiagnosticEntry[] = [];
  const pushDiagnostic = (
    step: string,
    status: CopartBidDiagnosticEntry['status'],
    message: string,
  ) => {
    diagnostics.push({
      step,
      status,
      message,
      at: new Date().toISOString(),
    });
  };

  try {
    pushDiagnostic(
      'session',
      'success',
      session.usedCachedSession
        ? 'Reused cached Copart session for secure WebView reconciliation.'
        : 'Started fresh Copart session for secure WebView reconciliation.',
    );
    pushDiagnostic(
      'callback',
      'success',
      `Secure WebView reported a successful bid signal for lot ${lotNumber}.`,
    );
    await context.safeGoto(session.page, targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await randomDelay(1200, 2000);

    const snapshot = await collectAndPersistAccountSnapshot(
      context.snapshotCollectionContext(),
      account,
      session.page,
      {
        startedAt,
        usedCachedSession: session.usedCachedSession,
        cookieExpiresAt: session.cookieExpiresAt,
        syncVehiclesAndBids: false,
        linkedByUserId: actor.id,
        linkedByUserEmail: actor.email,
      },
    );

    const myBidsLane = snapshot.enrichedPageSnapshots.find((entry) => entry.key === 'my-bids');
    const matchingRow = myBidsLane?.rows.find((row) => {
      const normalizedLotNumber =
        typeof row.normalized?.lotNumber === 'string' ? row.normalized.lotNumber : null;
      return normalizedLotNumber === lotNumber;
    });

    const liveCurrentBid =
      typeof matchingRow?.normalized?.currentBid === 'number'
        ? matchingRow.normalized.currentBid
        : null;
    const liveMaxBid =
      typeof matchingRow?.normalized?.myMaxBid === 'number'
        ? matchingRow.normalized.myMaxBid
        : null;
    const liveBidStatus =
      typeof matchingRow?.normalized?.bidStatus === 'string'
        ? matchingRow.normalized.bidStatus
        : null;
    const confirmedStatus =
      liveBidStatus && Object.values(BidStatus).includes(liveBidStatus as BidStatus)
        ? (liveBidStatus as BidStatus)
        : BidStatus.submitted;

    pushDiagnostic(
      'snapshot',
      matchingRow ? 'success' : 'info',
      matchingRow
        ? `Copart reflected the lot in My Bids${liveMaxBid ? ` with tracked max bid $${liveMaxBid.toLocaleString()}` : ''}.`
        : 'Copart signaled success in the live page, but My Bids had not reflected the lot yet during reconciliation.',
    );

    const { bidId, created } = await context.createOrReuseTrackedLocalBid({
      accountId: account.id,
      vehicleId: vehicle.id,
      brokerId: actorBroker?.id ?? vehicle.brokerId,
      customerId: vehicle.customerId,
      lotNumber,
      amount: dto.amount,
      status: confirmedStatus,
      enteredByUserId: actor.id,
    });
    pushDiagnostic(
      'local-sync',
      created ? 'success' : 'info',
      created
        ? `Recorded secure WebView bid locally for vehicle ${vehicle.id}.`
        : `Reused the recent secure WebView bid record for vehicle ${vehicle.id}.`,
    );

    const message = matchingRow
      ? liveMaxBid
        ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
        : 'Copart accepted the bid and the lot is now visible in My Bids.'
      : 'Copart confirmed the bid in the secure WebView. The workspace recorded it locally while My Bids catches up.';

    const bidAudit: CopartBidExecutionAudit = {
      lotNumber,
      vehicleId: vehicle.id,
      amount: dto.amount,
      accepted: true,
      message,
      checkedAt: snapshot.details.checkedAt,
      currentUrl: snapshot.details.currentUrl,
      liveBidStatus,
      liveCurrentBid,
      liveMaxBid,
      diagnostics,
    };
    await context.persistBidExecutionAudit(
      account,
      snapshot.details,
      bidAudit,
      startedAt,
      session.cookieExpiresAt,
    );

    return {
      accountId: account.id,
      vehicleId: vehicle.id,
      lotNumber,
      amount: dto.amount,
      remoteAccepted: true,
      message,
      usedCachedSession: session.usedCachedSession,
      checkedAt: snapshot.details.checkedAt,
      currentUrl: snapshot.details.currentUrl,
      cookieExpiresAt: session.cookieExpiresAt,
      liveBidStatus,
      liveCurrentBid,
      liveMaxBid,
      localBidId: bidId,
      diagnostics,
      details: snapshot.details,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown secure WebView bid reconciliation error';
    pushDiagnostic('failure', 'error', message);
    await safeCaptureScreenshot(
      session.page,
      `${ERROR_SCREENSHOT_PREFIX}-secure-webview-${Date.now()}.png`,
    );
    const details = context.auctionAccountsService.parseAuctionRunDetails(
      await context.prisma.auctionAccount
        .findUnique({
          where: { id: account.id },
          select: { lastRunDetails: true },
        })
        .then((entry) => entry?.lastRunDetails ?? null),
    ) ?? {
      platform: 'copart',
      authenticated: false,
      usedCachedSession: session.usedCachedSession,
      extractedData: message,
      currentUrl: session.page.url(),
      checkedAt: new Date().toISOString(),
      cookieExpiresAt: session.cookieExpiresAt,
      loginMode: session.usedCachedSession ? 'cached' : 'fresh',
    };
    const bidAudit: CopartBidExecutionAudit = {
      lotNumber,
      vehicleId: vehicle.id,
      amount: dto.amount,
      accepted: false,
      message,
      checkedAt: new Date().toISOString(),
      currentUrl: session.page.url(),
      liveBidStatus: null,
      liveCurrentBid: null,
      liveMaxBid: null,
      diagnostics,
    };
    await context.persistBidExecutionAudit(
      account,
      details,
      bidAudit,
      startedAt,
      session.cookieExpiresAt,
    );
    throw new InternalServerErrorException(message);
  } finally {
    await session.browser.close();
  }
}
