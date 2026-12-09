import { BidStatus, VehicleStatus } from '@prisma/client';
import type { PrismaService } from '../../../database/prisma.service';
import type { CopartPageSnapshot } from '../auction-accounts.service';
import { syncCopartSnapshots, type CopartSnapshotSyncContext } from './copart-snapshot-sync';

const createSnapshot = (
  rows: Array<Record<string, unknown>>,
  key = 'my-bids',
): CopartPageSnapshot =>
  ({
    key,
    label: key,
    url: `https://www.copart.com/${key}`,
    rows: rows.map((normalized) => ({ normalized })),
  }) as unknown as CopartPageSnapshot;

const createPrisma = () => ({
  vehicle: {
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue({ id: 'vehicle-1' }),
    create: jest.fn().mockResolvedValue({ id: 'vehicle-1' }),
  },
  bid: {
    findFirst: jest.fn().mockResolvedValue(null),
    update: jest.fn().mockResolvedValue({ id: 'bid-1' }),
    create: jest.fn().mockResolvedValue({ id: 'bid-1' }),
  },
});

const createContext = (
  prisma: ReturnType<typeof createPrisma> = createPrisma(),
): CopartSnapshotSyncContext => ({
  logger: { log: jest.fn() },
  prisma: prisma as unknown as PrismaService,
  ensureSyncAssignments: jest.fn().mockResolvedValue({
    brokerId: 'broker-1',
    customerId: 'customer-1',
    brokerCode: 'BRK',
    customerCode: 'CUS',
  }),
  maybeNotifyBrokerAboutSyncedBid: jest.fn().mockResolvedValue(undefined),
});

describe('syncCopartSnapshots', () => {
  it('creates a vehicle and bid for a new lot', async () => {
    const prisma = createPrisma();
    const context = createContext(prisma);

    const summary = await syncCopartSnapshots(context, 'dealer-1', 'account-1', [
      createSnapshot([{ lotNumber: '12345678', currentBid: 1500, make: 'Honda' }]),
    ]);

    expect(prisma.vehicle.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          dealerId: 'dealer-1',
          auctionAccountId: 'account-1',
          brokerId: 'broker-1',
          customerId: 'customer-1',
          lotNumber: '12345678',
          status: VehicleStatus.bidding,
        }),
      }),
    );
    expect(prisma.bid.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vehicleId: 'vehicle-1', status: BidStatus.pending }),
      }),
    );
    expect(summary).toMatchObject({
      synced: true,
      vehiclesCreated: 1,
      vehiclesUpdated: 0,
      bidsCreated: 1,
      bidsSkipped: 0,
      brokerCode: 'BRK',
    });
  });

  it('updates an existing vehicle and notifies on a changed bid', async () => {
    const prisma = createPrisma();
    prisma.vehicle.findFirst.mockResolvedValue({
      id: 'vehicle-1',
      year: 2020,
      make: 'Honda',
      model: 'Civic',
      vin: 'VIN',
      location: 'CA',
      titleCode: 'CLEAN',
      damage: null,
      odometer: null,
      estimatedValue: null,
      auctionDate: null,
      description: null,
      sourceUrl: null,
      imageUrl: null,
      imageUrls: [],
      sellerName: null,
      saleTitle: null,
      sellerHighlights: [],
    });
    prisma.bid.findFirst.mockResolvedValue({
      id: 'bid-1',
      brokerId: 'broker-1',
      amount: 100,
      status: BidStatus.submitted,
    });
    const context = createContext(prisma);

    const summary = await syncCopartSnapshots(context, 'dealer-1', 'account-1', [
      createSnapshot([{ lotNumber: '12345678', currentBid: 1500 }], 'lots-won'),
    ]);

    expect(prisma.vehicle.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'vehicle-1' },
        data: expect.objectContaining({ status: VehicleStatus.won }),
      }),
    );
    expect(prisma.bid.update).toHaveBeenCalled();
    expect(prisma.bid.create).not.toHaveBeenCalled();
    expect(context.maybeNotifyBrokerAboutSyncedBid).toHaveBeenCalledWith(
      expect.objectContaining({ bidId: 'bid-1', lotNumber: '12345678', amount: 1500 }),
    );
    expect(summary).toMatchObject({ vehiclesUpdated: 1, bidsCreated: 0, bidsSkipped: 1 });
  });

  it('skips an unchanged bid without notifying', async () => {
    const prisma = createPrisma();
    prisma.vehicle.findFirst.mockResolvedValue({ id: 'vehicle-1' });
    prisma.bid.findFirst.mockResolvedValue({
      id: 'bid-1',
      brokerId: 'broker-1',
      amount: 1500,
      status: BidStatus.submitted,
    });
    const context = createContext(prisma);

    const summary = await syncCopartSnapshots(context, 'dealer-1', 'account-1', [
      createSnapshot([{ lotNumber: '12345678', currentBid: 1500, bidStatus: 'winning' }]),
    ]);

    expect(prisma.bid.update).not.toHaveBeenCalled();
    expect(context.maybeNotifyBrokerAboutSyncedBid).not.toHaveBeenCalled();
    expect(summary).toMatchObject({ bidsSkipped: 1 });
  });

  it('skips rows without a lot number and bids without an amount', async () => {
    const context = createContext();

    const summary = await syncCopartSnapshots(context, 'dealer-1', 'account-1', [
      createSnapshot([{ currentBid: 10 }, { lotNumber: '12345678' }]),
    ]);

    expect(summary).toMatchObject({
      skippedRows: 1,
      bidsSkipped: 1,
      vehiclesCreated: 1,
      bidsCreated: 0,
    });
    expect(summary.warnings[0]).toContain('12345678');
  });

  it('deduplicates warnings and caps them at ten', async () => {
    const context = createContext();
    const rows = Array.from({ length: 12 }, () => ({ lotNumber: '12345678' }));

    const summary = await syncCopartSnapshots(context, 'dealer-1', 'account-1', [
      createSnapshot(rows),
    ]);

    expect(summary.warnings).toHaveLength(1);
  });
});
