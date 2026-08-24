import type { INestApplication } from '@nestjs/common';
import { AuctionPlatform } from '@prisma/client';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { createHttpTestApp } from '../../test-utils/http-test-app';

import { LotWatchlistController } from './lot-watchlist.controller';
import { VehiclesService } from './vehicles.service';

describe('Lot watchlist API', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: {
    lotWatchlistItem: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
      deleteMany: jest.Mock;
    };
    dealer: { findMany: jest.Mock };
    auctionAccount: { findFirst: jest.Mock };
  };
  let activityService: { record: jest.Mock };

  beforeEach(async () => {
    prisma = {
      lotWatchlistItem: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        deleteMany: jest.fn(),
      },
      dealer: { findMany: jest.fn() },
      auctionAccount: { findFirst: jest.fn() },
    };

    activityService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const testApp = await createHttpTestApp({
      controllers: [LotWatchlistController],
      providers: [
        VehiclesService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: CopartSessionService,
          useValue: { searchPublicInventory: jest.fn(), fetchPublicLotDetail: jest.fn() },
        },
        { provide: ActivityService, useValue: activityService },
      ],
    });

    app = testApp.app;
    baseUrl = testApp.baseUrl;
  });

  afterEach(async () => {
    await app.close();
  });

  it('saves a watchlist entry for a dealer and records the add event', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-record-1' }]);
    prisma.auctionAccount.findFirst.mockResolvedValue({ id: 'account-1' });
    prisma.lotWatchlistItem.findUnique.mockResolvedValue(null);
    prisma.lotWatchlistItem.upsert.mockResolvedValue({
      id: 'watch-1',
      userId: 'dealer-1',
      platform: AuctionPlatform.copart,
      lotNumber: '12345678',
      sourceUrl: 'https://www.copart.com/lot/12345678',
      user: { id: 'dealer-1', name: 'Dealer', email: 'dealer@example.com', role: Role.DEALER },
    });

    const response = await fetch(`${baseUrl}/api/vehicles/watchlist`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': Role.DEALER,
        'x-test-user-id': 'dealer-1',
      },
      body: JSON.stringify({
        lotNumber: 'https://www.copart.com/lot/12345678',
        saleTitle: '2020 Toyota Camry',
      }),
    });

    expect(response.status).toBe(201);
    expect(prisma.lotWatchlistItem.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_platform_lotNumber: {
            userId: 'dealer-1',
            platform: AuctionPlatform.copart,
            lotNumber: '12345678',
          },
        },
        create: expect.objectContaining({
          sourceUrl: 'https://www.copart.com/lot/12345678',
          auctionAccountId: 'account-1',
        }),
      }),
    );
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'dealer-1',
        type: 'watchlist_added',
        title: 'Lot watchlist item added',
      }),
    );

    const body = await response.json();
    expect(body).toEqual(
      expect.objectContaining({
        id: 'watch-1',
        lotNumber: '12345678',
        isOwnItem: true,
      }),
    );
  });

  it('removes a watchlist entry for a broker and records the removal event', async () => {
    prisma.lotWatchlistItem.findUnique.mockResolvedValue({
      id: 'watch-2',
      sourceUrl: 'https://www.copart.com/lot/12345678',
    });
    prisma.lotWatchlistItem.deleteMany.mockResolvedValue({ count: 1 });

    const response = await fetch(`${baseUrl}/api/vehicles/watchlist/12345678?platform=copart`, {
      method: 'DELETE',
      headers: {
        'x-test-role': Role.BROKER,
        'x-test-user-id': 'broker-1',
      },
    });

    expect(response.status).toBe(200);
    expect(prisma.lotWatchlistItem.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: 'broker-1',
        platform: AuctionPlatform.copart,
        lotNumber: '12345678',
      },
    });
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'broker-1',
        type: 'watchlist_removed',
        metadata: expect.objectContaining({
          lotNumber: '12345678',
          platform: AuctionPlatform.copart,
        }),
      }),
    );

    expect(await response.json()).toEqual({ removed: true });
  });

  it('rejects watchlist writes for customer accounts', async () => {
    const response = await fetch(`${baseUrl}/api/vehicles/watchlist`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-role': Role.CUSTOMER,
        'x-test-user-id': 'customer-1',
      },
      body: JSON.stringify({ lotNumber: '12345678' }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual(
      expect.objectContaining({
        message: 'Watchlist access is limited to admin, dealer, and broker users',
        statusCode: 403,
      }),
    );
  });
});
