import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { Role } from '../../../common/enums/role.enum';
import { AuctionAutomationAccount } from '../auction-accounts.service';

import {
  CopartMobileBidValidationContext,
  validateMobileBidForActor,
} from './copart-mobile-bid-validation';

const account = {
  id: 'account-1',
  dealerId: 'dealer-1',
  platform: 'copart',
  status: 'connected',
  email: 'broker@example.com',
  password: 'secret',
} as unknown as AuctionAutomationAccount;

function createContext(): {
  context: CopartMobileBidValidationContext;
  prisma: {
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
    activityEvent: { count: jest.Mock };
  };
  activityService: { record: jest.Mock };
  findTrackedVehicleForBid: jest.Mock;
} {
  const prisma = {
    broker: { findUnique: jest.fn() },
    customer: { findUnique: jest.fn() },
    activityEvent: { count: jest.fn().mockResolvedValue(0) },
  };
  const activityService = { record: jest.fn().mockResolvedValue({ id: 'activity-1' }) };
  const findTrackedVehicleForBid = jest.fn().mockResolvedValue(null);
  const context: CopartMobileBidValidationContext = {
    auctionAccountsService: {
      getAccessibleAutomationAccount: jest.fn().mockResolvedValue(account),
    },
    prisma: prisma as never,
    activityService: activityService as never,
    resolveCopartWebviewTargetUrl: jest.fn().mockReturnValue('https://www.copart.com/lot/74029845'),
    findTrackedVehicleForBid,
  };

  return { context, prisma, activityService, findTrackedVehicleForBid };
}

const brokerActor = { id: 'user-1', email: 'broker@example.com', role: Role.BROKER };
const customerActor = { id: 'user-2', email: 'customer@example.com', role: Role.CUSTOMER };
const adminActor = { id: 'user-3', email: 'admin@example.com', role: Role.ADMIN };

describe('validateMobileBidForActor', () => {
  it('rejects non-Copart accounts', async () => {
    const { context } = createContext();
    (context.auctionAccountsService.getAccessibleAutomationAccount as jest.Mock).mockResolvedValue({
      ...account,
      platform: 'manheim',
    });

    await expect(
      validateMobileBidForActor(
        context,
        { accountId: 'account-1', lotNumber: '74029845', amount: 1000 },
        brokerActor,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('approves a broker bid and records the activity', async () => {
    const { context, prisma, activityService } = createContext();
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    const result = await validateMobileBidForActor(
      context,
      { accountId: 'account-1', lotNumber: ' 74029845 ', amount: 2500, vehicleId: 'vehicle-1' },
      brokerActor,
    );

    expect(result).toEqual(
      expect.objectContaining({
        accountId: 'account-1',
        lotNumber: '74029845',
        amount: 2500,
        allowed: true,
        maxAllowedAmount: null,
        remainingDailyBids: null,
      }),
    );
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        brokerId: 'broker-1',
        type: 'bid_submitted',
        title: 'Secure WebView bid approved',
      }),
    );
  });

  it('rejects a broker without a profile in the account workspace', async () => {
    const { context, prisma } = createContext();
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-2' });

    await expect(
      validateMobileBidForActor(
        context,
        { accountId: 'account-1', lotNumber: '74029845', amount: 2500 },
        brokerActor,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks a customer bid above the policy limit', async () => {
    const { context, prisma, activityService } = createContext();
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: { maxBidAmount: 1000, maxDailyBids: null, allowLiveBidding: true },
    });

    const result = await validateMobileBidForActor(
      context,
      { accountId: 'account-1', lotNumber: '74029845', amount: 1500 },
      customerActor,
    );

    expect(result.allowed).toBe(false);
    expect(result.maxAllowedAmount).toBe(1000);
    expect(result.message).toContain('exceeds the configured customer limit');
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'bid_requested', title: 'Secure WebView bid blocked' }),
    );
  });

  it('blocks a customer bid when the daily limit is reached', async () => {
    const { context, prisma } = createContext();
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: { maxBidAmount: null, maxDailyBids: 3, allowLiveBidding: true },
    });
    prisma.activityEvent.count.mockResolvedValue(3);

    const result = await validateMobileBidForActor(
      context,
      { accountId: 'account-1', lotNumber: '74029845', amount: 500 },
      customerActor,
    );

    expect(result.allowed).toBe(false);
    expect(result.remainingDailyBids).toBe(0);
    expect(result.message).toBe('Daily live bidding limit reached for this customer.');
  });

  it('skips policy checks and activity for live auction joins', async () => {
    const { context, prisma, activityService } = createContext();
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: { maxBidAmount: 1, maxDailyBids: 1, allowLiveBidding: true },
    });

    const result = await validateMobileBidForActor(
      context,
      { accountId: 'account-1', lotNumber: '74029845', amount: 0 },
      customerActor,
    );

    expect(result.allowed).toBe(true);
    expect(result.message).toBe('Live auction join approved for Copart handoff.');
    expect(prisma.activityEvent.count).not.toHaveBeenCalled();
    expect(activityService.record).not.toHaveBeenCalled();
  });

  it('falls back to the requested vehicle id when no tracked vehicle is found', async () => {
    const { context } = createContext();

    const result = await validateMobileBidForActor(
      context,
      { accountId: 'account-1', lotNumber: '74029845', amount: 500, vehicleId: 'vehicle-9' },
      adminActor,
    );

    expect(result.vehicleId).toBe('vehicle-9');
  });
});
