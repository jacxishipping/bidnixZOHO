import { ForbiddenException } from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';

import { Role } from '../../common/enums/role.enum';
import { PrismaService } from '../../database/prisma.service';
import { CopartSessionService } from '../auction-accounts/copart-session.service';
import { ActivityService } from '../activity/activity.service';

import { VehiclesService } from './vehicles.service';

describe('VehiclesService', () => {
  let prisma: {
    user: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock; findFirst: jest.Mock; findMany: jest.Mock };
    broker: { findUnique: jest.Mock; findMany: jest.Mock };
    auctionAccountAccessGrant: { findMany: jest.Mock };
    auctionAccount: { findMany: jest.Mock; findFirst: jest.Mock };
    lotWatchlistItem: { findMany: jest.Mock };
    vehicle: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      create: jest.Mock;
    };
    dealer: { findUnique: jest.Mock; findMany: jest.Mock };
  };
  let service: VehiclesService;
  let copartSessionService: {
    fetchLotImageGallery: jest.Mock;
    fetchLotDetail: jest.Mock;
    fetchPublicLotDetail: jest.Mock;
    searchAuthenticatedInventory: jest.Mock;
    searchPublicInventory: jest.Mock;
  };
  let activityService: { record: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
      broker: { findUnique: jest.fn(), findMany: jest.fn() },
      auctionAccountAccessGrant: { findMany: jest.fn() },
      auctionAccount: { findMany: jest.fn(), findFirst: jest.fn() },
      lotWatchlistItem: { findMany: jest.fn() },
      vehicle: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      dealer: { findUnique: jest.fn(), findMany: jest.fn() },
    };

    copartSessionService = {
      fetchLotImageGallery: jest.fn(),
      fetchLotDetail: jest.fn(),
      fetchPublicLotDetail: jest.fn(),
      searchAuthenticatedInventory: jest.fn(),
      searchPublicInventory: jest.fn(),
    };

    activityService = {
      record: jest.fn(),
    };

    service = new VehiclesService(
      prisma as unknown as PrismaService,
      copartSessionService as unknown as CopartSessionService,
      activityService as unknown as ActivityService,
    );
  });

  it('returns no vehicles for customers without an active account grant', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeMaxBid: true,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);

    const result = await service.findAll(
      { dealerId: 'dealer-1' },
      { id: 'user-1', email: 'a@example.com', role: Role.CUSTOMER },
    );

    expect(result.total).toBe(0);
    expect(result.data).toEqual([]);
  });

  it('scopes dealer vehicle listings to the owned dealers and won purchases by default', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }, { id: 'dealer-2' }]);
    prisma.vehicle.findMany.mockResolvedValue([]);
    prisma.vehicle.count.mockResolvedValue(0);

    await service.findAll(
      {},
      { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
    );

    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dealerId: { in: ['dealer-1', 'dealer-2'] },
          AND: expect.arrayContaining([
            {
              OR: [{ purchase: { isNot: null } }, { status: 'won' }],
            },
          ]),
        }),
      }),
    );
  });

  it('falls back to public Copart search when an authenticated dealer session has no parsed rows', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.auctionAccount.findFirst.mockResolvedValue({ id: 'account-1' });
    copartSessionService.searchAuthenticatedInventory.mockResolvedValue({
      query: 'toyota',
      searchResultsLabel: 'Search results for: toyota',
      results: [],
    });
    copartSessionService.searchPublicInventory.mockResolvedValue({
      query: 'toyota',
      searchResultsLabel: 'Search results for: toyota',
      results: [{ lotNumber: '99999495' }],
    });

    await expect(
      service.searchAuthenticatedCopartInventory(
        { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
        'toyota',
        24,
      ),
    ).resolves.toEqual(expect.objectContaining({ results: [{ lotNumber: '99999495' }] }));
    expect(copartSessionService.searchPublicInventory).toHaveBeenCalledWith('toyota', 24);
  });

  it('lets dealers review saved lots from auction accounts they own', async () => {
    prisma.auctionAccount.findMany.mockResolvedValue([{ id: 'account-1' }]);
    prisma.lotWatchlistItem.findMany.mockResolvedValue([]);

    await service.getLotWatchlist(
      { id: 'dealer-owner-1', email: 'dealer@test.com', role: Role.DEALER },
      'mine',
    );

    expect(prisma.lotWatchlistItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { auctionAccountId: { in: ['account-1'] } },
            { userId: 'dealer-owner-1' },
            {
              auctionAccountId: null,
              user: { brokerProfile: { dealer: { ownerId: 'dealer-owner-1' } } },
            },
          ],
        },
      }),
    );
  });

  it('keeps broker saved lots scoped to the broker user', async () => {
    prisma.lotWatchlistItem.findMany.mockResolvedValue([]);

    await service.getLotWatchlist(
      { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER },
      'all',
    );

    expect(prisma.lotWatchlistItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'broker-user-1' } }),
    );
  });

  it('scopes broker vehicle listings to the broker vehicle records and won purchases by default', async () => {
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);
    prisma.vehicle.findMany.mockResolvedValue([]);
    prisma.vehicle.count.mockResolvedValue(0);

    await service.findAll({}, { id: 'broker-user-1', email: 'broker@test.com', role: Role.BROKER });

    expect(prisma.vehicle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          brokerId: 'broker-1',
          AND: expect.arrayContaining([
            {
              OR: [{ purchase: { isNot: null } }, { status: 'won' }],
            },
          ]),
        }),
      }),
    );
  });

  it('masks customer-restricted fields on detailed vehicle payloads', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: false,
        canSeeSellerName: false,
        canSeeMaxBid: false,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
      { auctionAccountId: 'account-1' },
    ]);
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      saleTitle: 'Premium Lot',
      sellerName: 'Secret Seller',
      sellerHighlights: ['Fleet'],
      bids: [
        { id: 'bid-1', amount: new Decimal(5000), status: 'submitted', createdAt: new Date() },
      ],
    });

    const result = await service.findOneDetailed('vehicle-1', {
      id: 'user-1',
      email: 'a@example.com',
      role: Role.CUSTOMER,
    });

    expect(result.saleTitle).toBeNull();
    expect(result.sellerName).toBeNull();
    expect(result.sellerHighlights).toEqual([]);
    expect(result.bids).toEqual([]);
  });

  it('includes purchase pricing details on detailed vehicle payloads', async () => {
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      auctionAccountId: 'account-1',
      purchase: {
        id: 'purchase-1',
        finalPrice: new Decimal(12000),
        fees: new Decimal(850),
        totalCost: new Decimal(12850),
        createdAt: new Date('2024-01-15T00:00:00.000Z'),
        invoice: {
          id: 'invoice-1',
          externalInvoiceNo: 'INV-100',
          status: 'partially_paid',
          subtotal: new Decimal(12000),
          fees: new Decimal(850),
          total: new Decimal(12850),
          dueAt: new Date('2024-01-20T00:00:00.000Z'),
          issuedAt: new Date('2024-01-16T00:00:00.000Z'),
          paidAt: null,
          payments: [{ amount: new Decimal(5000) }, { amount: new Decimal(2850) }],
        },
      },
      bids: [],
    });

    const result = await service.findOneDetailed('vehicle-1', {
      id: 'dealer-owner-1',
      email: 'dealer@test.com',
      role: Role.ADMIN,
    });

    expect(result.purchase).toEqual(
      expect.objectContaining({
        id: 'purchase-1',
        finalPrice: expect.any(Decimal),
        fees: expect.any(Decimal),
        totalCost: expect.any(Decimal),
        invoice: expect.objectContaining({
          id: 'invoice-1',
          amountPaid: 7850,
          balanceDue: 5000,
          paymentsCount: 2,
        }),
      }),
    );
  });

  it('throws when a customer without a grant opens a detailed vehicle view', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'customer-1',
      dealerId: 'dealer-1',
      policy: {
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeMaxBid: true,
        canSeeUnscheduledVehicles: true,
      },
    });
    prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([]);
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      auctionAccountId: 'account-1',
      bids: [],
    });

    await expect(
      service.findOneDetailed('vehicle-1', {
        id: 'user-1',
        email: 'a@example.com',
        role: Role.CUSTOMER,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('uses public search fields as fallback when the public lot detail scrape is sparse', async () => {
    copartSessionService.searchPublicInventory.mockResolvedValue({
      query: '74029845',
      searchResultsLabel: null,
      results: [
        {
          lotNumber: '74029845',
          title: '2014 TOYOTA CAMRY',
          sourceUrl: 'https://www.copart.com/lot/74029845',
          imageUrl: 'https://images.example.com/search.jpg',
          location: 'TX - DALLAS',
          saleInfo: 'TX - DALLAS | May 1, 2026',
          titleType: 'TX - CERTIFICATE OF TITLE',
          damage: 'Front End',
          odometer: '120,000 mi Actual',
          estimatedRetailValue: 8500,
          currentBid: 6200,
        },
      ],
    });
    copartSessionService.fetchPublicLotDetail.mockResolvedValue({
      lotNumber: '74029845',
      sourceUrl: 'https://www.copart.com/lot/74029845',
      year: null,
      make: null,
      model: null,
      vin: null,
      location: null,
      titleCode: null,
      damage: null,
      odometer: null,
      estimatedValue: null,
      auctionDate: null,
      description: null,
      imageUrl: null,
      imageUrls: [],
      sellerName: null,
      saleTitle: null,
      sellerHighlights: [],
    });

    const result = await service.getPublicCopartLotDetail('74029845');

    expect(copartSessionService.searchPublicInventory).toHaveBeenCalledWith('74029845', 24);
    expect(copartSessionService.fetchPublicLotDetail).toHaveBeenCalledWith('74029845');
    expect(result).toEqual(
      expect.objectContaining({
        lotNumber: '74029845',
        platform: 'copart',
        sourceUrl: 'https://www.copart.com/lot/74029845',
        year: 2014,
        make: 'TOYOTA',
        model: 'CAMRY',
        location: 'TX - DALLAS',
        titleCode: 'TX - CERTIFICATE OF TITLE',
        damage: 'Front End',
        odometer: '120,000 mi Actual',
        estimatedValue: 8500,
        imageUrl: 'https://images.example.com/search.jpg',
        imageUrls: ['https://images.example.com/search.jpg'],
        saleTitle: '2014 TOYOTA CAMRY',
      }),
    );
  });

  it('throws when a broker opens another broker vehicle detail', async () => {
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-2',
      auctionAccountId: 'account-1',
      bids: [],
    });
    prisma.broker.findUnique.mockResolvedValue({ id: 'broker-1', dealerId: 'dealer-1' });

    await expect(
      service.findOneDetailed('vehicle-1', {
        id: 'broker-user-1',
        email: 'broker@test.com',
        role: Role.BROKER,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('refreshes and persists live Copart lot details when a vehicle is opened', async () => {
    prisma.vehicle.findFirst.mockResolvedValue(null);
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      customerId: 'customer-1',
      auctionAccountId: 'account-1',
      lotNumber: '74029845',
      platform: 'copart',
      sourceUrl: null,
      year: 2012,
      make: 'TOYOTA',
      model: 'PRIUS',
      imageUrl: 'https://images.example.com/old.jpg',
      imageUrls: [],
      sellerHighlights: [],
      purchase: null,
      bids: [],
    });
    prisma.vehicle.update.mockResolvedValue({});
    copartSessionService.fetchLotDetail.mockResolvedValue({
      lotNumber: '74029845',
      sourceUrl: 'https://www.copart.com/lot/74029845',
      year: 2014,
      make: 'TOYOTA',
      model: 'CAMRY',
      vin: '4T1BF1FK7EU000000',
      location: 'TX - DALLAS',
      titleCode: 'TX - CERTIFICATE OF TITLE',
      damage: 'Front End',
      odometer: '120,000 mi Actual',
      estimatedValue: 8500,
      auctionDate: '2026-05-01T10:00:00.000Z',
      description: 'Location: TX - DALLAS | Title: TX - CERTIFICATE OF TITLE | Damage: Front End',
      imageUrl: 'https://images.example.com/1.jpg',
      imageUrls: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
      sellerName: 'Example Seller',
      saleTitle: '2014 TOYOTA CAMRY',
      sellerHighlights: ['Run and Drive'],
    });

    const result = await service.findOneDetailed('vehicle-1', {
      id: 'admin-1',
      email: 'admin@example.com',
      role: Role.ADMIN,
    });

    expect(copartSessionService.fetchLotDetail).toHaveBeenCalledWith('account-1', '74029845', null);
    expect(prisma.vehicle.update).toHaveBeenCalledWith({
      where: { id: 'vehicle-1' },
      data: expect.objectContaining({
        year: 2014,
        make: 'TOYOTA',
        model: 'CAMRY',
        vin: '4T1BF1FK7EU000000',
        location: 'TX - DALLAS',
        titleCode: 'TX - CERTIFICATE OF TITLE',
        damage: 'Front End',
        odometer: '120,000 mi Actual',
        estimatedValue: 8500,
        sourceUrl: 'https://www.copart.com/lot/74029845',
        imageUrl: 'https://images.example.com/1.jpg',
        imageUrls: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
        sellerName: 'Example Seller',
        saleTitle: '2014 TOYOTA CAMRY',
        sellerHighlights: ['Run and Drive'],
      }),
    });
    expect(result).toEqual(
      expect.objectContaining({
        year: 2014,
        make: 'TOYOTA',
        model: 'CAMRY',
        vin: '4T1BF1FK7EU000000',
        location: 'TX - DALLAS',
        titleCode: 'TX - CERTIFICATE OF TITLE',
        damage: 'Front End',
        odometer: '120,000 mi Actual',
        estimatedValue: 8500,
        sourceUrl: 'https://www.copart.com/lot/74029845',
        imageUrl: 'https://images.example.com/1.jpg',
        imageUrls: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
        sellerName: 'Example Seller',
        saleTitle: '2014 TOYOTA CAMRY',
        sellerHighlights: ['Run and Drive'],
      }),
    );
  });

  it('persists recovered gallery images when the fallback returns more than the stored record', async () => {
    prisma.vehicle.findFirst.mockResolvedValue(null);
    prisma.vehicle.findUnique.mockResolvedValue({
      id: 'vehicle-1',
      dealerId: 'dealer-1',
      brokerId: 'broker-1',
      auctionAccountId: 'account-1',
      lotNumber: '12345',
      platform: 'copart',
      sourceUrl: null,
      imageUrl: 'https://images.example.com/1.jpg',
      imageUrls: [],
      bids: [],
    });
    prisma.vehicle.update.mockResolvedValue({});
    copartSessionService.fetchLotImageGallery.mockResolvedValue([
      'https://images.example.com/1.jpg',
      'https://images.example.com/2.jpg',
    ]);

    const result = await service.findGallery('vehicle-1', {
      id: 'admin-1',
      email: 'admin@example.com',
      role: Role.ADMIN,
    });

    expect(result).toEqual({
      images: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
    });
    expect(prisma.vehicle.update).toHaveBeenCalledWith({
      where: { id: 'vehicle-1' },
      data: {
        imageUrl: 'https://images.example.com/1.jpg',
        imageUrls: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
      },
    });
    expect(copartSessionService.fetchLotImageGallery).toHaveBeenCalledWith(
      'account-1',
      '12345',
      null,
    );
  });

  it('imports a Copart lot by canonical lot number and creates a watching vehicle record', async () => {
    prisma.dealer.findMany.mockResolvedValue([{ id: 'dealer-1' }]);
    prisma.dealer.findUnique.mockResolvedValue({ defaultAuctionAccountId: 'account-1' });
    prisma.broker.findMany.mockResolvedValue([{ id: 'broker-1' }]);
    prisma.customer.findMany.mockResolvedValue([{ id: 'customer-1' }]);
    prisma.auctionAccount.findMany.mockResolvedValue([{ id: 'account-1' }]);
    prisma.vehicle.findFirst.mockResolvedValue(null);
    prisma.vehicle.create.mockResolvedValue({ id: 'vehicle-99' });
    copartSessionService.fetchLotDetail.mockResolvedValue({
      lotNumber: '74029845',
      sourceUrl: 'https://www.copart.com/lot/74029845',
      year: 2014,
      make: 'TOYOTA',
      model: 'CAMRY',
      vin: '4T1BF1FK7EU000000',
      location: 'TX - DALLAS',
      titleCode: 'TX - CERTIFICATE OF TITLE',
      damage: 'Front End',
      odometer: '120,000 mi Actual',
      estimatedValue: 8500,
      auctionDate: '2026-05-01T10:00:00.000Z',
      description: 'Location: TX - DALLAS | Title: TX - CERTIFICATE OF TITLE | Damage: Front End',
      imageUrl: 'https://images.example.com/1.jpg',
      imageUrls: ['https://images.example.com/1.jpg', 'https://images.example.com/2.jpg'],
      sellerName: 'Example Seller',
      saleTitle: '2014 TOYOTA CAMRY',
      sellerHighlights: ['Run and Drive'],
    });

    const result = await service.importCopartLot(
      { lotInput: 'https://www.copart.com/lot/74029845' },
      { id: 'admin-1', email: 'admin@example.com', role: Role.ADMIN },
    );

    expect(copartSessionService.fetchLotDetail).toHaveBeenCalledWith(
      'account-1',
      '74029845',
      'https://www.copart.com/lot/74029845',
    );
    expect(prisma.vehicle.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        lotNumber: '74029845',
        platform: 'copart',
        status: 'watching',
        dealerId: 'dealer-1',
        brokerId: 'broker-1',
        customerId: 'customer-1',
        auctionAccountId: 'account-1',
        sourceUrl: 'https://www.copart.com/lot/74029845',
        year: 2014,
        make: 'TOYOTA',
        model: 'CAMRY',
      }),
      select: { id: true },
    });
    expect(result).toEqual({
      vehicleId: 'vehicle-99',
      created: true,
      lotNumber: '74029845',
    });
  });
});
