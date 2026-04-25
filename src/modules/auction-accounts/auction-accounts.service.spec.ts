import { ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { Role } from '../../common/enums/role.enum';

import { AuctionAccountsService } from './auction-accounts.service';

describe('AuctionAccountsService', () => {
  let prisma: {
    dealer: { findMany: jest.Mock };
    customer: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    auctionAccount: { findFirst: jest.Mock; findUnique: jest.Mock };
    auctionAccountAccessGrant: { findFirst: jest.Mock };
    vehicle: { findMany: jest.Mock };
  };
  let config: { auctionCredentialsEncryptionKey: string };
  let service: AuctionAccountsService;

  beforeEach(() => {
    prisma = {
      dealer: { findMany: jest.fn() },
      customer: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      auctionAccount: { findFirst: jest.fn(), findUnique: jest.fn() },
      auctionAccountAccessGrant: { findFirst: jest.fn() },
      vehicle: { findMany: jest.fn() },
    };

    config = {
      auctionCredentialsEncryptionKey: '12345678901234567890123456789012',
    };

    service = new AuctionAccountsService(prisma as unknown as PrismaService, config as unknown as AppConfigService, { get: jest.fn(), set: jest.fn(), del: jest.fn(), ping: jest.fn() } as any);
  });

  it('masks customer-restricted live feed fields', async () => {
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({
        id: 'customer-1',
        policy: {
          canSeeAuctionName: false,
          canSeeSellerName: false,
          canSeeExactFees: false,
          canSeeMaxBid: false,
          canSeeUnscheduledVehicles: true,
        },
      })
      .mockResolvedValueOnce({ id: 'customer-1' })
      .mockResolvedValueOnce({ id: 'customer-1' });
    prisma.auctionAccount.findFirst.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      email: (service as any).encrypt('copart@example.com'),
      lastRunStatus: 'ok',
      lastRunAt: new Date('2026-04-14T10:00:00Z'),
      lastExtractedValue: null,
      lastRunDetails: {
        loginMode: 'cached',
        checkedAt: '2026-04-14T10:00:00Z',
        pageSnapshots: [
          {
            key: 'todays-auctions',
            label: 'Today',
            url: 'https://copart.example/live',
            headers: [],
            rowCount: 1,
            emptyMessage: null,
            rows: [
              {
                values: {},
                primaryUrl: 'https://copart.example/lot/1',
                normalized: {
                  auctionState: 'live-now',
                  lotNumber: 'LOT123',
                  currentBid: 5100,
                  myMaxBid: 5200,
                  invoiceAmount: 350,
                  saleTitle: 'Premium Lot',
                  sellerName: 'Secret Seller',
                },
              },
            ],
          },
        ],
      },
    });
    prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({
      canViewInvoices: true,
      canViewPayments: true,
      hideMaxBidFromCustomer: true,
      canPlaceLiveBids: false,
    });
    prisma.vehicle.findMany.mockResolvedValue([{ id: 'vehicle-1', lotNumber: 'LOT123', bids: [] }]);

    const result = await service.getCopartLiveFeed({ id: 'user-1', email: 'c@example.com', role: Role.CUSTOMER });

    expect(result.liveNowRows).toHaveLength(1);
    expect(result.liveNowRows[0].lotNumber).toBe('LOT123');
    expect(result.lanes[0].rows[0].myMaxBid).toBeNull();
    expect(result.lanes[0].rows[0].invoiceAmount).toBeNull();
    expect(result.lanes[0].rows[0].saleTitle).toBeNull();
    expect(result.lanes[0].rows[0].sellerName).toBeNull();
    expect(result.lanes[0].rows[0].label).toBe('Lot #LOT123');
  });

  it('blocks live bid account access without a grant that allows live bidding', async () => {
    prisma.customer.findUnique
      .mockResolvedValueOnce({ dealerId: 'dealer-1' })
      .mockResolvedValueOnce({ id: 'customer-1' });
    prisma.auctionAccount.findFirst.mockResolvedValue({ id: 'account-1', dealerId: 'dealer-1', platform: 'copart', status: 'connected' });
    prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

    await expect(service.getAccessibleAutomationAccount('account-1', { id: 'user-1', email: 'c@example.com', role: Role.CUSTOMER })).rejects.toThrow(ForbiddenException);
  });
});