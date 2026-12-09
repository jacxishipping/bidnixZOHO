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
import type {
  AuctionAutomationAccount,
  AuctionAccountsService,
  AuctionRunDetails,
  CopartBidDiagnosticEntry,
  CopartBidExecutionAudit,
} from '../auction-accounts.service';
import type { PlaceCopartBidDto } from '../dto/place-copart-bid.dto';
import type { AuthenticatedCopartSession } from './copart-authenticated-session';
import { submitBidOnLotPage } from './copart-bid-submission';
import { safeCaptureScreenshot } from './copart-page-actions';
import { buildCopartLotUrl } from './copart-parsing';
import { collectAndPersistAccountSnapshot } from './copart-snapshot-collection';
import type { CopartSnapshotCollectionContext } from './copart-snapshot-collection';

export const ERROR_SCREENSHOT_PREFIX = 'error-copart';

export type CopartBidExecutionResult = {
  accountId: string;
  vehicleId: string;
  lotNumber: string;
  amount: number;
  remoteAccepted: boolean;
  message: string;
  usedCachedSession: boolean;
  checkedAt: string;
  currentUrl: string;
  cookieExpiresAt: string | null;
  liveBidStatus: string | null;
  liveCurrentBid: number | null;
  liveMaxBid: number | null;
  localBidId: string;
  diagnostics: CopartBidDiagnosticEntry[];
  details: AuctionRunDetails;
};

export interface CopartPlaceBidContext {
  prisma: PrismaService;
  auctionAccountsService: Pick<
    AuctionAccountsService,
    'getAccessibleAutomationAccount' | 'parseAuctionRunDetails'
  >;
  createAuthenticatedSession(
    account: AuctionAutomationAccount,
    options?: {
      isVerification?: boolean;
      requireBrowserless?: boolean;
      targetUrl?: string;
      linkedByUser?: { id: string; email: string };
    },
  ): Promise<AuthenticatedCopartSession>;
  snapshotCollectionContext(): CopartSnapshotCollectionContext;
  persistBidExecutionAudit(
    account: AuctionAutomationAccount,
    details: AuctionRunDetails,
    audit: CopartBidExecutionAudit,
    startedAt: Date,
    cookieExpiresAt: string | null,
  ): Promise<void>;
  createOrReuseTrackedLocalBid(params: {
    accountId: string;
    vehicleId: string;
    brokerId: string;
    customerId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
    enteredByUserId: string;
  }): Promise<{ bidId: string; created: boolean }>;
  openLotAndPrepareBidEntry(
    page: Page,
    lotUrl: string,
    pushDiagnostic?: (
      step: string,
      status: CopartBidDiagnosticEntry['status'],
      message: string,
    ) => void,
  ): Promise<void>;
}

export async function placeCopartBidForActor(
  context: CopartPlaceBidContext,
  dto: PlaceCopartBidDto,
  actor: AuthUser,
): Promise<CopartBidExecutionResult> {
  if (actor.role !== Role.BROKER) {
    throw new ForbiddenException('Only broker users can place remote Copart bids from mobile');
  }

  const account = await context.auctionAccountsService.getAccessibleAutomationAccount(
    dto.accountId,
    actor,
  );

  if (account.platform !== 'copart') {
    throw new BadRequestException('Remote bidding is only available for Copart accounts');
  }

  const brokerProfile = await context.prisma.broker.findUnique({
    where: { userId: actor.id },
    select: { id: true, dealerId: true },
  });

  if (!brokerProfile) {
    throw new ForbiddenException('Broker profile not found');
  }

  const vehicle = await context.prisma.vehicle.findUnique({
    where: { id: dto.vehicleId },
    select: {
      id: true,
      dealerId: true,
      customerId: true,
      lotNumber: true,
      sourceUrl: true,
    },
  });

  if (!vehicle) {
    throw new BadRequestException('Vehicle not found');
  }

  if (vehicle.dealerId !== brokerProfile.dealerId || account.dealerId !== brokerProfile.dealerId) {
    throw new ForbiddenException(
      'Broker, vehicle, and Copart account must belong to the same dealer',
    );
  }

  const startedAt = new Date();
  const session = await context.createAuthenticatedSession(account, {
    linkedByUser: { id: actor.id, email: actor.email },
  });
  const lotNumber = dto.lotNumber?.trim() || vehicle.lotNumber;
  const lotUrl = vehicle.sourceUrl?.trim() || buildCopartLotUrl(lotNumber);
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
      session.usedCachedSession ? 'Reused cached Copart session.' : 'Started fresh Copart session.',
    );
    pushDiagnostic('lot-open', 'info', `Opening lot ${lotNumber} on Copart.`);
    await context.openLotAndPrepareBidEntry(session.page, lotUrl, pushDiagnostic);
    pushDiagnostic(
      'bid-fill',
      'info',
      `Submitting upstream bid for $${dto.amount.toLocaleString()}.`,
    );
    await submitBidOnLotPage(session.page, dto.amount, pushDiagnostic);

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

    const remoteAccepted = Boolean(matchingRow);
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
      remoteAccepted ? 'success' : 'error',
      remoteAccepted
        ? `Copart reflected the lot in My Bids${liveMaxBid ? ` with max bid $${liveMaxBid.toLocaleString()}` : ''}.`
        : 'Copart did not reflect the lot in My Bids after submission.',
    );

    if (!remoteAccepted) {
      await context.persistBidExecutionAudit(
        account,
        snapshot.details,
        {
          lotNumber,
          vehicleId: vehicle.id,
          amount: dto.amount,
          accepted: false,
          message:
            'Copart did not show the lot in My Bids after submission. The upstream bid could not be confirmed.',
          checkedAt: snapshot.details.checkedAt,
          currentUrl: snapshot.details.currentUrl,
          liveBidStatus,
          liveCurrentBid,
          liveMaxBid,
          diagnostics,
        },
        startedAt,
        session.cookieExpiresAt,
      );
      throw new Error(
        'Copart did not show the lot in My Bids after submission. The upstream bid could not be confirmed.',
      );
    }

    const { bidId, created } = await context.createOrReuseTrackedLocalBid({
      accountId: account.id,
      vehicleId: vehicle.id,
      brokerId: brokerProfile.id,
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
        ? `Recorded successful bid locally for vehicle ${vehicle.id}.`
        : `Reused the recent live-lane bid record for vehicle ${vehicle.id}.`,
    );

    const bidAudit: CopartBidExecutionAudit = {
      lotNumber,
      vehicleId: vehicle.id,
      amount: dto.amount,
      accepted: true,
      message: liveMaxBid
        ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
        : 'Copart accepted the bid and the lot is now visible in My Bids.',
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
      message: liveMaxBid
        ? `Copart accepted the bid and now shows a tracked max bid of $${liveMaxBid.toLocaleString()}.`
        : 'Copart accepted the bid and the lot is now visible in My Bids.',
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
    const message = error instanceof Error ? error.message : 'Unknown Copart bid placement error';
    pushDiagnostic('failure', 'error', message);
    await safeCaptureScreenshot(session.page, `${ERROR_SCREENSHOT_PREFIX}-bid-${Date.now()}.png`);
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
