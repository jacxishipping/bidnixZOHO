import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';

import { Role } from '../../../common/enums/role.enum';
import type { AuthUser } from '../../../common/interfaces/auth-user.interface';

import { placeCopartBidForActor } from './copart-place-bid';
import type { CopartPlaceBidContext } from './copart-place-bid';
import { submitBidOnLotPage } from './copart-bid-submission';
import { safeCaptureScreenshot } from './copart-page-actions';
import { collectAndPersistAccountSnapshot } from './copart-snapshot-collection';

jest.mock('./copart-bid-submission', () => ({ submitBidOnLotPage: jest.fn() }));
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
  amount: 5000,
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
      vehicle: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'vehicle-1',
          dealerId: 'dealer-1',
          customerId: 'customer-1',
          lotNumber: 'LOT123',
          sourceUrl: 'https://www.copart.com/lot/LOT123',
        }),
      },
      auctionAccount: { findUnique: jest.fn().mockResolvedValue({ lastRunDetails: null }) },
    },
    auctionAccountsService: {
      getAccessibleAutomationAccount: jest.fn().mockResolvedValue(account),
      parseAuctionRunDetails: jest.fn().mockReturnValue(null),
    },
    createAuthenticatedSession: jest.fn().mockResolvedValue({
      browser: { close },
      page,
      usedCachedSession: true,
      cookieExpiresAt: null,
    }),
    snapshotCollectionContext: jest.fn().mockReturnValue({}),
    persistBidExecutionAudit: jest.fn().mockResolvedValue(undefined),
    createOrReuseTrackedLocalBid: jest.fn().mockResolvedValue({ bidId: 'bid-1', created: true }),
    openLotAndPrepareBidEntry: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };

  return { context: context as unknown as CopartPlaceBidContext & typeof context, close, page };
}

function mockMyBidsRow(normalized: Record<string, unknown> | null) {
  (collectAndPersistAccountSnapshot as jest.Mock).mockResolvedValue({
    enrichedPageSnapshots: normalized
      ? [{ key: 'my-bids', rows: [{ normalized: { lotNumber: 'LOT123', ...normalized } }] }]
      : [{ key: 'my-bids', rows: [] }],
    details: snapshotDetails,
  });
}

describe('placeCopartBidForActor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects actors without the broker role', async () => {
    const { context } = createContext();

    await expect(
      placeCopartBidForActor(context, dto, {
        ...actor,
        role: Role.CUSTOMER,
      } as unknown as AuthUser),
    ).rejects.toThrow(ForbiddenException);
    expect(context.createAuthenticatedSession).not.toHaveBeenCalled();
  });

  it('rejects accounts that are not Copart accounts', async () => {
    const { context } = createContext();
    context.auctionAccountsService.getAccessibleAutomationAccount.mockResolvedValue({
      ...account,
      platform: 'iaai',
    });

    await expect(placeCopartBidForActor(context, dto, actor)).rejects.toThrow(BadRequestException);
  });

  it('requires a broker profile for the acting user', async () => {
    const { context } = createContext();
    context.prisma.broker.findUnique.mockResolvedValue(null);

    await expect(placeCopartBidForActor(context, dto, actor)).rejects.toThrow(ForbiddenException);
  });

  it('rejects vehicles outside the broker dealer', async () => {
    const { context } = createContext();
    context.prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-2',
      customerId: 'customer-1',
      lotNumber: 'LOT123',
      sourceUrl: null,
    });

    await expect(placeCopartBidForActor(context, dto, actor)).rejects.toThrow(ForbiddenException);
  });

  it('records a confirmed upstream bid locally and audits it', async () => {
    const { context, close } = createContext();
    mockMyBidsRow({ currentBid: 4000, myMaxBid: 5000, bidStatus: 'submitted' });

    const result = await placeCopartBidForActor(context, dto, actor);

    expect(context.openLotAndPrepareBidEntry).toHaveBeenCalled();
    expect(submitBidOnLotPage).toHaveBeenCalledWith(expect.anything(), 5000, expect.any(Function));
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
      }),
    );
    expect(close).toHaveBeenCalled();
  });

  it('fails the bid when Copart does not reflect the lot in My Bids', async () => {
    const { context, close } = createContext();
    mockMyBidsRow(null);

    await expect(placeCopartBidForActor(context, dto, actor)).rejects.toThrow(
      'Copart did not show the lot in My Bids',
    );

    expect(context.persistBidExecutionAudit).toHaveBeenCalledWith(
      expect.anything(),
      snapshotDetails,
      expect.objectContaining({ accepted: false }),
      expect.any(Date),
      null,
    );
    expect(context.createOrReuseTrackedLocalBid).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('captures a screenshot and audits unexpected failures', async () => {
    const { context, close } = createContext();
    context.openLotAndPrepareBidEntry.mockRejectedValue(new Error('lot page exploded'));

    await expect(placeCopartBidForActor(context, dto, actor)).rejects.toThrow(
      InternalServerErrorException,
    );

    expect(safeCaptureScreenshot).toHaveBeenCalled();
    expect(context.persistBidExecutionAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ currentUrl: 'https://www.copart.com/lot/LOT123' }),
      expect.objectContaining({ accepted: false, message: 'lot page exploded' }),
      expect.any(Date),
      null,
    );
    expect(close).toHaveBeenCalled();
  });
});
