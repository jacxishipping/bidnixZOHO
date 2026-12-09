import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Role } from '../../../common/enums/role.enum';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface';

import { finalizeSecureWebviewBid } from './copart-mobile-bid-finalization';
import type { CopartMobileBidFinalizationContext } from './copart-mobile-bid-finalization';
import { safeCaptureScreenshot } from './copart-page-actions';
import { collectAndPersistAccountSnapshot } from './copart-snapshot-collection';

jest.mock('./copart-page-actions', () => ({
  safeCaptureScreenshot: jest.fn(),
  ERROR_SCREENSHOT_PREFIX: 'error-copart',
}));
jest.mock('./copart-snapshot-collection', () => ({
  collectAndPersistAccountSnapshot: jest.fn(),
}));
jest.mock('./copart-delay', () => ({ randomDelay: jest.fn().mockResolvedValue(undefined) }));

const account = {
  id: 'account-1',
  dealerId: 'dealer-1',
  platform: 'copart',
  status: 'connected',
  email: 'broker@example.com',
  password: 'secret',
};

const actor = {
  id: 'broker-user-1',
  email: 'broker@example.com',
  role: Role.BROKER,
} as unknown as AuthUser;

const dto = {
  accountId: 'account-1',
  vehicleId: 'vehicle-1',
  lotNumber: 'LOT123',
  targetUrl: 'https://www.copart.com/lot/LOT123',
  amount: 5000,
};

const vehicle = {
  id: 'vehicle-1',
  brokerId: 'vehicle-broker-1',
  customerId: 'customer-1',
  dealerId: 'dealer-1',
  lotNumber: 'LOT123',
  sourceUrl: 'https://www.copart.com/lot/LOT123',
};

const snapshotDetails = {
  platform: 'copart',
  authenticated: true,
  usedCachedSession: true,
  extractedData: 'ok',
  currentUrl: 'https://www.copart.com/lot/LOT123',
  checkedAt: '2026-07-19T00:00:00.000Z',
  cookieExpiresAt: null,
  loginMode: 'cached',
};

function createContext(overrides: Record<string, unknown> = {}) {
  const close = jest.fn().mockResolvedValue(undefined);
  const page = { url: jest.fn().mockReturnValue('https://www.copart.com/lot/LOT123') };
  const context = {
    prisma: {
      broker: { findUnique: jest.fn().mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' }) },
      auctionAccount: { findUnique: jest.fn().mockResolvedValue({ lastRunDetails: null }) },
    },
    auctionAccountsService: {
      getAccessibleAutomationAccount: jest.fn().mockResolvedValue(account),
      parseAuctionRunDetails: jest.fn().mockReturnValue(null),
    },
    resolveCopartWebviewTargetUrl: jest.fn().mockReturnValue('https://www.copart.com/lot/LOT123'),
    findTrackedVehicleForBid: jest.fn().mockResolvedValue(vehicle),
    createAuthenticatedSession: jest.fn().mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    }),
    safeGoto: jest.fn().mockResolvedValue(undefined),
    snapshotCollectionContext: jest.fn().mockReturnValue({}),
    createOrReuseTrackedLocalBid: jest.fn().mockResolvedValue({ bidId: 'bid-1', created: true }),
    persistBidExecutionAudit: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  return {
    context: context as unknown as CopartMobileBidFinalizationContext & typeof context,
    close,
    page,
  };
}

function mockMyBidsRow(normalized: Record<string, unknown> | null) {
  (collectAndPersistAccountSnapshot as jest.Mock).mockResolvedValue({
    enrichedPageSnapshots: normalized
      ? [{ key: 'my-bids', rows: [{ normalized: { lotNumber: 'LOT123', ...normalized } }] }]
      : [{ key: 'my-bids', rows: [] }],
    details: snapshotDetails,
  });
}

describe('finalizeSecureWebviewBid', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects accounts that are not Copart accounts', async () => {
    const { context } = createContext();
    context.auctionAccountsService.getAccessibleAutomationAccount.mockResolvedValue({
      ...account,
      platform: 'iaai',
    });

    await expect(finalizeSecureWebviewBid(context, dto, actor)).rejects.toThrow(
      BadRequestException,
    );
    expect(context.createAuthenticatedSession).not.toHaveBeenCalled();
  });

  it('rejects lots that are not linked to a tracked vehicle', async () => {
    const { context } = createContext();
    context.findTrackedVehicleForBid.mockResolvedValue(null);

    await expect(finalizeSecureWebviewBid(context, dto, actor)).rejects.toThrow(
      'This Copart lot is not linked to a tracked vehicle yet',
    );
    expect(context.createAuthenticatedSession).not.toHaveBeenCalled();
  });

  it('rejects broker actors whose profile belongs to another dealer', async () => {
    const { context } = createContext();
    context.prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-2' });

    await expect(finalizeSecureWebviewBid(context, dto, actor)).rejects.toThrow(ForbiddenException);
    expect(context.createAuthenticatedSession).not.toHaveBeenCalled();
  });

  it('records a reconciled bid when My Bids reflects the lot', async () => {
    const { context, close } = createContext();
    mockMyBidsRow({ currentBid: 4000, myMaxBid: 5000, bidStatus: 'submitted' });

    const result = await finalizeSecureWebviewBid(context, dto, actor);

    expect(context.resolveCopartWebviewTargetUrl).toHaveBeenCalledWith(
      'https://www.copart.com/lot/LOT123',
      'LOT123',
    );
    expect(context.createAuthenticatedSession).toHaveBeenCalledWith(account, {
      linkedByUser: { id: 'broker-user-1', email: 'broker@example.com' },
    });
    expect(context.safeGoto).toHaveBeenCalledWith(
      expect.anything(),
      'https://www.copart.com/lot/LOT123',
      expect.objectContaining({ waitUntil: 'domcontentloaded' }),
    );
    expect(context.createOrReuseTrackedLocalBid).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        lotNumber: 'LOT123',
        amount: 5000,
        enteredByUserId: 'broker-user-1',
      }),
    );
    expect(context.persistBidExecutionAudit).toHaveBeenCalledWith(
      expect.anything(),
      snapshotDetails,
      expect.objectContaining({ accepted: true, liveMaxBid: 5000 }),
      expect.any(Date),
      null,
    );
    expect(result).toEqual(
      expect.objectContaining({
        remoteAccepted: true,
        localBidId: 'bid-1',
        lotNumber: 'LOT123',
        liveMaxBid: 5000,
        usedCachedSession: true,
      }),
    );
    expect(close).toHaveBeenCalled();
  });

  it('records the bid locally while My Bids catches up', async () => {
    const { context, close } = createContext();
    mockMyBidsRow(null);

    const result = await finalizeSecureWebviewBid(context, dto, actor);

    expect(context.createOrReuseTrackedLocalBid).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'submitted' }),
    );
    expect(context.persistBidExecutionAudit).toHaveBeenCalledWith(
      expect.anything(),
      snapshotDetails,
      expect.objectContaining({ accepted: true, liveMaxBid: null }),
      expect.any(Date),
      null,
    );
    expect(result.message).toContain('catches up');
    expect(close).toHaveBeenCalled();
  });

  it('captures a screenshot, audits the failure and closes the browser', async () => {
    const { context, close } = createContext();
    context.safeGoto.mockRejectedValue(new Error('lot page exploded'));

    await expect(finalizeSecureWebviewBid(context, dto, actor)).rejects.toThrow(
      InternalServerErrorException,
    );

    expect(safeCaptureScreenshot).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('error-copart-secure-webview-'),
    );
    expect(context.persistBidExecutionAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ currentUrl: 'https://www.copart.com/lot/LOT123' }),
      expect.objectContaining({ accepted: false, message: 'lot page exploded' }),
      expect.any(Date),
      null,
    );
    expect(context.createOrReuseTrackedLocalBid).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});
