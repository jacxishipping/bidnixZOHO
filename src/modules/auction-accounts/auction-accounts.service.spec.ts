import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { AppConfigService } from '../../config/app-config.service';
import { Role } from '../../common/enums/role.enum';
import { ActivityService } from '../activity/activity.service';

import { AuctionAccountsService } from './auction-accounts.service';

describe('AuctionAccountsService', () => {
  let prisma: {
    $transaction: jest.Mock;
    dealer: { findMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    customer: { findUnique: jest.Mock };
    broker: { findUnique: jest.Mock };
    auctionAccount: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
    };
    auctionAccountAccessGrant: { findFirst: jest.Mock; deleteMany: jest.Mock };
    vehicle: { findMany: jest.Mock; deleteMany: jest.Mock };
    bid: { findMany: jest.Mock };
    invoice: { findMany: jest.Mock; deleteMany: jest.Mock };
    activityEvent: { deleteMany: jest.Mock };
    vehicleAssignment: { deleteMany: jest.Mock };
  };
  let config: { auctionCredentialsEncryptionKey: string };
  let redisCache: { get: jest.Mock; set: jest.Mock; del: jest.Mock; ping: jest.Mock };
  let activityService: { record: jest.Mock };
  let service: AuctionAccountsService;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(),
      dealer: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
      customer: { findUnique: jest.fn() },
      broker: { findUnique: jest.fn() },
      auctionAccount: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
      },
      auctionAccountAccessGrant: { findFirst: jest.fn(), deleteMany: jest.fn() },
      vehicle: { findMany: jest.fn(), deleteMany: jest.fn() },
      bid: { findMany: jest.fn() },
      invoice: { findMany: jest.fn(), deleteMany: jest.fn() },
      activityEvent: { deleteMany: jest.fn() },
      vehicleAssignment: { deleteMany: jest.fn() },
    };

    prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) =>
      callback(prisma),
    );

    config = {
      auctionCredentialsEncryptionKey: '12345678901234567890123456789012',
    };

    redisCache = { get: jest.fn(), set: jest.fn(), del: jest.fn(), ping: jest.fn() };
    activityService = { record: jest.fn() };

    service = new AuctionAccountsService(
      prisma as unknown as PrismaService,
      config as unknown as AppConfigService,
      redisCache as any,
      activityService as unknown as ActivityService,
    );
  });

  it('marks the first linked account as the dealer default', async () => {
    prisma.dealer.findUnique.mockResolvedValue({ id: 'dealer-1', defaultAuctionAccountId: null });
    prisma.auctionAccount.create.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      platform: 'copart',
      email: (service as any).encrypt('default@example.com'),
      password: (service as any).encrypt('password123'),
      status: 'active',
      sessionPayload: null,
      lastRunStatus: null,
      lastExtractedValue: null,
      lastRunDetails: null,
      lastSessionExpiresAt: null,
      lastRunAt: null,
      createdAt: new Date('2026-05-01T10:00:00Z'),
      updatedAt: new Date('2026-05-01T10:00:00Z'),
      deletedAt: null,
    });

    const result = await service.create(
      {
        dealerId: 'dealer-1',
        platform: 'copart',
        email: 'default@example.com',
        password: 'password123',
        status: 'active',
      },
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(prisma.dealer.update).toHaveBeenCalledWith({
      where: { id: 'dealer-1' },
      data: { defaultAuctionAccountId: 'account-1' },
    });
    expect(result.isDefault).toBe(true);
  });

  it('lets a dealer create an auction account without explicitly sending dealerId when only one dealer is owned', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.dealer.findUnique.mockResolvedValue({ id: 'dealer-1', defaultAuctionAccountId: null });
    prisma.auctionAccount.findFirst.mockResolvedValue(null);
    prisma.auctionAccount.create.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      platform: 'copart',
      email: (service as any).encrypt('dealer@example.com'),
      password: (service as any).encrypt('password123'),
      status: 'active',
      sessionPayload: null,
      lastRunStatus: null,
      lastExtractedValue: null,
      lastRunDetails: null,
      lastSessionExpiresAt: null,
      lastRunAt: null,
      createdAt: new Date('2026-05-01T10:00:00Z'),
      updatedAt: new Date('2026-05-01T10:00:00Z'),
      deletedAt: null,
    });

    const result = await service.create(
      {
        platform: 'copart',
        email: 'dealer@example.com',
        password: 'password123',
        status: 'active',
      },
      { id: 'dealer-user-1', email: 'dealer@example.com', role: Role.DEALER },
    );

    expect(prisma.auctionAccount.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ dealerId: 'dealer-1' }) }),
    );
    expect(result.dealerId).toBe('dealer-1');
  });

  it('blocks a dealer from creating an auction account for another dealer', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);

    await expect(
      service.create(
        {
          dealerId: 'dealer-2',
          platform: 'copart',
          email: 'dealer@example.com',
          password: 'password123',
          status: 'active',
        },
        { id: 'dealer-user-1', email: 'dealer@example.com', role: Role.DEALER },
      ),
    ).rejects.toThrow('Dealer can only create auction accounts for owned dealers');
  });

  it('keeps list accounts visible when encrypted credentials are unreadable', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.auctionAccount.findMany.mockResolvedValue([
      {
        id: 'account-valid',
        dealerId: 'dealer-1',
        platform: 'copart',
        email: (service as any).encrypt('valid@example.com'),
        password: (service as any).encrypt('password123'),
        status: 'active',
        sessionPayload: null,
        lastRunStatus: null,
        lastExtractedValue: null,
        lastRunDetails: null,
        lastSessionExpiresAt: null,
        lastRunAt: null,
        createdAt: new Date('2026-05-01T10:00:00Z'),
        updatedAt: new Date('2026-05-01T10:00:00Z'),
        deletedAt: null,
        dealer: { defaultAuctionAccountId: 'account-valid' },
        accessGrants: [],
      },
      {
        id: 'account-invalid',
        dealerId: 'dealer-1',
        platform: 'copart',
        email: 'legacy-plain-email@example.com',
        password: (service as any).encrypt('password123'),
        status: 'active',
        sessionPayload: null,
        lastRunStatus: null,
        lastExtractedValue: null,
        lastRunDetails: null,
        lastSessionExpiresAt: null,
        lastRunAt: null,
        createdAt: new Date('2026-05-01T10:00:00Z'),
        updatedAt: new Date('2026-05-01T10:00:00Z'),
        deletedAt: null,
        dealer: { defaultAuctionAccountId: 'account-valid' },
        accessGrants: [],
      },
    ]);
    prisma.auctionAccount.count.mockResolvedValue(2);

    const result = await service.findAll(
      {},
      { id: 'admin-user-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(result.data).toHaveLength(2);
    expect(result.data[0].id).toBe('account-valid');
    expect(result.data[0].email).toBe('valid@example.com');
    expect(result.data[1].id).toBe('account-invalid');
    expect(result.data[1].email).toBe('Unreadable credentials');
    expect(result.total).toBe(2);
  });

  it('prefers the dealer default account when resolving the live feed', async () => {
    prisma.dealer.findMany
      .mockResolvedValueOnce([{ id: 'dealer-1' }])
      .mockResolvedValueOnce([{ defaultAuctionAccountId: 'account-default' }]);
    prisma.auctionAccount.findFirst.mockResolvedValue({
      id: 'account-default',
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
                },
              },
            ],
          },
        ],
      },
    });
    prisma.vehicle.findMany.mockResolvedValue([{ id: 'vehicle-1', lotNumber: 'LOT123', bids: [] }]);

    const result = await service.getCopartLiveFeed({
      id: 'dealer-user-1',
      email: 'dealer@example.com',
      role: Role.DEALER,
    });

    expect(prisma.auctionAccount.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ['account-default'] } }),
      }),
    );
    expect(result.accountId).toBe('account-default');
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
    prisma.dealer.findMany.mockResolvedValueOnce([{ defaultAuctionAccountId: null }]);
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

    const result = await service.getCopartLiveFeed({
      id: 'user-1',
      email: 'c@example.com',
      role: Role.CUSTOMER,
    });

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
    prisma.auctionAccount.findFirst.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      platform: 'copart',
      status: 'connected',
    });
    prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue(null);

    await expect(
      service.getAccessibleAutomationAccount('account-1', {
        id: 'user-1',
        email: 'c@example.com',
        role: Role.CUSTOMER,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('returns a clear error when automation credentials are unreadable', async () => {
    prisma.auctionAccount.findFirst.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      platform: 'copart',
      email: 'legacy-plain-email@example.com',
      password: (service as any).encrypt('password123'),
      status: 'connected',
      dealer: {
        ownerId: 'dealer-owner-1',
      },
    });

    await expect(
      service.getAutomationAccount('account-1', {
        id: 'dealer-owner-1',
        email: 'dealer@example.com',
        role: Role.DEALER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('removes account-scoped saved data when unlinking an auction account', async () => {
    prisma.auctionAccount.findUnique.mockResolvedValue({
      id: 'account-1',
      dealerId: 'dealer-1',
      deletedAt: null,
      dealer: {
        defaultAuctionAccountId: 'account-1',
      },
    });
    prisma.vehicle.findMany.mockResolvedValue([{ id: 'vehicle-1' }]);
    prisma.bid.findMany.mockResolvedValue([{ id: 'bid-1' }]);
    prisma.invoice.findMany.mockResolvedValueOnce([{ id: 'invoice-1' }]).mockResolvedValueOnce([]);
    prisma.auctionAccount.findFirst.mockResolvedValue({ id: 'account-2' });

    await service.remove('account-1');

    expect(prisma.activityEvent.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { auctionAccountId: 'account-1' },
          { vehicleId: { in: ['vehicle-1'] } },
          { bidId: { in: ['bid-1'] } },
          { invoiceId: { in: ['invoice-1'] } },
        ],
      },
    });
    expect(prisma.vehicleAssignment.deleteMany).toHaveBeenCalledWith({
      where: { auctionAccountId: 'account-1' },
    });
    expect(prisma.invoice.deleteMany).toHaveBeenCalledWith({
      where: { auctionAccountId: 'account-1' },
    });
    expect(prisma.vehicle.deleteMany).toHaveBeenCalledWith({
      where: { auctionAccountId: 'account-1' },
    });
    expect(prisma.auctionAccountAccessGrant.deleteMany).toHaveBeenCalledWith({
      where: { auctionAccountId: 'account-1' },
    });
    expect(prisma.auctionAccount.update).toHaveBeenCalledWith({
      where: { id: 'account-1' },
      data: expect.objectContaining({
        deletedAt: expect.any(Date),
        sessionPayload: null,
        lastRunStatus: null,
        lastExtractedValue: null,
        lastRunDetails: expect.anything(),
        lastSessionExpiresAt: null,
        lastRunAt: null,
      }),
    });
    expect(prisma.dealer.update).toHaveBeenCalledWith({
      where: { id: 'dealer-1' },
      data: { defaultAuctionAccountId: 'account-2' },
    });
    expect(redisCache.del).toHaveBeenCalledWith('session:copart:account-1');
  });
});
