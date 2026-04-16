import { ForbiddenException } from '@nestjs/common';

import { Role } from '../../common/enums/role.enum';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';

import { AuctionAccountsService } from './auction-accounts.service';
import { CopartSessionService } from './copart-session.service';

describe('CopartSessionService', () => {
  let prisma: {
    customer: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    vehicle: { findFirst: jest.Mock };
    activityEvent: { count: jest.Mock };
  };
  let auctionAccountsService: { getAccessibleAutomationAccount: jest.Mock };
  let activityService: { record: jest.Mock };
  let service: CopartSessionService;

  beforeEach(() => {
    prisma = {
      customer: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      vehicle: { findFirst: jest.fn() },
      activityEvent: { count: jest.fn() },
    };

    auctionAccountsService = {
      getAccessibleAutomationAccount: jest.fn().mockResolvedValue({
        id: 'account-1',
        dealerId: 'dealer-1',
        platform: 'copart',
        status: 'connected',
        email: 'broker@example.com',
        password: 'secret',
      }),
    };

    activityService = {
      record: jest.fn().mockResolvedValue({ id: 'activity-1' }),
    };

    service = new CopartSessionService(
      auctionAccountsService as unknown as AuctionAccountsService,
      {} as AppConfigService,
      prisma as unknown as PrismaService,
      activityService as unknown as ActivityService,
      {} as NotificationsService,
    );
  });

  it('blocks customer bids above the configured policy amount', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        maxBidAmount: 5000,
        maxDailyBids: 3,
        allowLiveBidding: true,
      },
    });
    prisma.activityEvent.count.mockResolvedValue(1);

    const result = await service.validateMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 5200,
        targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
      },
      { id: 'user-1', email: 'customer@example.com', role: Role.CUSTOMER },
    );

    expect(result.allowed).toBe(false);
    expect(result.message).toContain('configured customer limit');
    expect(result.maxAllowedAmount).toBe(5000);
    expect(activityService.record).toHaveBeenCalledWith(expect.objectContaining({
      customerId: 'customer-1',
      title: 'Secure WebView bid blocked',
    }));
  });

  it('blocks customer bids when the daily limit is exhausted', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        maxBidAmount: 8000,
        maxDailyBids: 2,
        allowLiveBidding: true,
      },
    });
    prisma.activityEvent.count.mockResolvedValue(2);

    const result = await service.validateMobileBidForActor(
      {
        accountId: 'account-1',
        vehicleId: 'vehicle-1',
        lotNumber: 'LOT123',
        amount: 3000,
        targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
      },
      { id: 'user-1', email: 'customer@example.com', role: Role.CUSTOMER },
    );

    expect(result.allowed).toBe(false);
    expect(result.remainingDailyBids).toBe(0);
    expect(result.message).toContain('Daily live bidding limit reached');
  });

  it('requires a broker profile for broker-side approval', async () => {
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1', lotNumber: 'LOT123' });
    prisma.broker.findUnique.mockResolvedValue(null);

    await expect(
      service.validateMobileBidForActor(
        {
          accountId: 'account-1',
          vehicleId: 'vehicle-1',
          lotNumber: 'LOT123',
          amount: 3000,
          targetUrl: 'https://www.copart.com/lotSearchResults?free=true',
        },
        { id: 'user-2', email: 'broker@example.com', role: Role.BROKER },
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});