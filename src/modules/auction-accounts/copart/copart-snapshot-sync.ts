import { BidSource, BidStatus, Prisma, VehicleStatus } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import type { CopartPageSnapshot, CopartSyncSummary } from '../auction-accounts.service';
import { mapBidStatus } from './copart-parsing';

export type CopartSnapshotSyncContext = {
  logger: { log(message: string): void };
  prisma: PrismaService;
  ensureSyncAssignments: (dealerId: string) => Promise<{
    brokerId: string;
    customerId: string;
    brokerCode: string | null;
    customerCode: string | null;
  }>;
  maybeNotifyBrokerAboutSyncedBid: (params: {
    bidId: string;
    brokerId: string;
    vehicleId: string;
    lotNumber: string;
    amount: number;
    status: BidStatus;
  }) => Promise<void>;
};

export async function syncCopartSnapshots(
  context: CopartSnapshotSyncContext,
  dealerId: string,
  auctionAccountId: string,
  pageSnapshots: CopartPageSnapshot[],
): Promise<CopartSyncSummary> {
  const warnings: string[] = [];
  const assignments = await context.ensureSyncAssignments(dealerId);
  let vehiclesCreated = 0;
  let vehiclesUpdated = 0;
  let bidsCreated = 0;
  let bidsSkipped = 0;
  let skippedRows = 0;
  const seenLotsByPage = new Map<string, Set<string>>();
  const seenPageKeysByLot = new Map<string, Set<string>>();
  let duplicateRowsWithinPage = 0;
  let overlappingRowsAcrossPages = 0;
  const duplicateLotsWithinPage = new Set<string>();
  const overlappingLotsAcrossPages = new Set<string>();

  const syncableRows = pageSnapshots.flatMap((snapshot) =>
    snapshot.rows.map((row) => ({ pageKey: snapshot.key, row })),
  );

  for (const entry of syncableRows) {
    const normalized = entry.row.normalized ?? {};
    const lotNumber = typeof normalized.lotNumber === 'string' ? normalized.lotNumber : null;

    if (!lotNumber) {
      skippedRows += 1;
      continue;
    }

    const pageLots = seenLotsByPage.get(entry.pageKey) ?? new Set<string>();
    if (pageLots.has(lotNumber)) {
      duplicateRowsWithinPage += 1;
      duplicateLotsWithinPage.add(lotNumber);
    } else {
      pageLots.add(lotNumber);
      seenLotsByPage.set(entry.pageKey, pageLots);
    }

    const pageKeysForLot = seenPageKeysByLot.get(lotNumber) ?? new Set<string>();
    if (!pageKeysForLot.has(entry.pageKey) && pageKeysForLot.size > 0) {
      overlappingRowsAcrossPages += 1;
      overlappingLotsAcrossPages.add(lotNumber);
    }
    pageKeysForLot.add(entry.pageKey);
    seenPageKeysByLot.set(lotNumber, pageKeysForLot);

    const vehicleStatus = entry.pageKey === 'lots-won' ? VehicleStatus.won : VehicleStatus.bidding;
    const existingVehicle = await context.prisma.vehicle.findFirst({
      where: {
        dealerId,
        lotNumber,
      },
    });

    const vehicle = existingVehicle
      ? await context.prisma.vehicle.update({
          where: { id: existingVehicle.id },
          data: {
            auctionAccountId,
            status: vehicleStatus,
            platform: 'copart',
            year: typeof normalized.year === 'number' ? normalized.year : existingVehicle.year,
            make: typeof normalized.make === 'string' ? normalized.make : existingVehicle.make,
            model: typeof normalized.model === 'string' ? normalized.model : existingVehicle.model,
            vin: typeof normalized.vin === 'string' ? normalized.vin : existingVehicle.vin,
            location:
              typeof normalized.location === 'string'
                ? normalized.location
                : existingVehicle.location,
            titleCode:
              typeof normalized.titleCode === 'string'
                ? normalized.titleCode
                : existingVehicle.titleCode,
            damage:
              typeof normalized.damage === 'string' ? normalized.damage : existingVehicle.damage,
            odometer:
              typeof normalized.odometer === 'string'
                ? normalized.odometer
                : existingVehicle.odometer,
            estimatedValue:
              typeof normalized.estimatedValue === 'number'
                ? normalized.estimatedValue
                : existingVehicle.estimatedValue,
            auctionDate:
              typeof normalized.auctionDate === 'string'
                ? new Date(normalized.auctionDate)
                : existingVehicle.auctionDate,
            description:
              typeof normalized.description === 'string'
                ? normalized.description
                : existingVehicle.description,
            sourceUrl:
              typeof normalized.sourceUrl === 'string'
                ? normalized.sourceUrl
                : existingVehicle.sourceUrl,
            imageUrl:
              typeof normalized.imageUrl === 'string'
                ? normalized.imageUrl
                : existingVehicle.imageUrl,
            imageUrls: Array.isArray(normalized.imageUrls)
              ? normalized.imageUrls.filter((value): value is string => typeof value === 'string')
              : existingVehicle.imageUrls,
            sellerName:
              typeof normalized.sellerName === 'string'
                ? normalized.sellerName
                : existingVehicle.sellerName,
            saleTitle:
              typeof normalized.saleTitle === 'string'
                ? normalized.saleTitle
                : existingVehicle.saleTitle,
            sellerHighlights: Array.isArray(normalized.sellerHighlights)
              ? normalized.sellerHighlights.filter(
                  (value): value is string => typeof value === 'string',
                )
              : existingVehicle.sellerHighlights,
          },
        })
      : await context.prisma.vehicle.create({
          data: {
            dealerId,
            auctionAccountId,
            brokerId: assignments.brokerId,
            customerId: assignments.customerId,
            lotNumber,
            platform: 'copart',
            status: vehicleStatus,
            year: typeof normalized.year === 'number' ? normalized.year : null,
            make: typeof normalized.make === 'string' ? normalized.make : null,
            model: typeof normalized.model === 'string' ? normalized.model : null,
            vin: typeof normalized.vin === 'string' ? normalized.vin : null,
            location: typeof normalized.location === 'string' ? normalized.location : null,
            titleCode: typeof normalized.titleCode === 'string' ? normalized.titleCode : null,
            damage: typeof normalized.damage === 'string' ? normalized.damage : null,
            odometer: typeof normalized.odometer === 'string' ? normalized.odometer : null,
            estimatedValue:
              typeof normalized.estimatedValue === 'number' ? normalized.estimatedValue : null,
            auctionDate:
              typeof normalized.auctionDate === 'string' ? new Date(normalized.auctionDate) : null,
            description: typeof normalized.description === 'string' ? normalized.description : null,
            sourceUrl: typeof normalized.sourceUrl === 'string' ? normalized.sourceUrl : null,
            imageUrl: typeof normalized.imageUrl === 'string' ? normalized.imageUrl : null,
            imageUrls: Array.isArray(normalized.imageUrls)
              ? normalized.imageUrls.filter((value): value is string => typeof value === 'string')
              : [],
            sellerName: typeof normalized.sellerName === 'string' ? normalized.sellerName : null,
            saleTitle: typeof normalized.saleTitle === 'string' ? normalized.saleTitle : null,
            sellerHighlights: Array.isArray(normalized.sellerHighlights)
              ? normalized.sellerHighlights.filter(
                  (value): value is string => typeof value === 'string',
                )
              : [],
          },
        });

    if (existingVehicle) {
      vehiclesUpdated += 1;
    } else {
      vehiclesCreated += 1;
    }

    const amount =
      typeof normalized.currentBid === 'number'
        ? normalized.currentBid
        : typeof normalized.invoiceAmount === 'number'
          ? normalized.invoiceAmount
          : typeof normalized.myMaxBid === 'number'
            ? normalized.myMaxBid
            : null;

    if (amount === null) {
      bidsSkipped += 1;
      warnings.push(`Skipped bid sync for lot ${lotNumber} because no amount was available.`);
      continue;
    }

    const status =
      entry.pageKey === 'lots-won'
        ? BidStatus.won
        : mapBidStatus(typeof normalized.bidStatus === 'string' ? normalized.bidStatus : undefined);

    const existingBid = await context.prisma.bid.findFirst({
      where: {
        vehicleId: vehicle.id,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (existingBid && Number(existingBid.amount) === amount && existingBid.status === status) {
      bidsSkipped += 1;
      continue;
    }

    if (existingBid) {
      await context.prisma.bid.update({
        where: { id: existingBid.id },
        data: {
          amount: new Prisma.Decimal(amount),
          status,
          auctionAccountId,
        },
      });
      await context.maybeNotifyBrokerAboutSyncedBid({
        bidId: existingBid.id,
        brokerId: existingBid.brokerId,
        vehicleId: vehicle.id,
        lotNumber,
        amount,
        status,
      });
      bidsSkipped += 1;
      continue;
    }

    const createdBid = await context.prisma.bid.create({
      data: {
        vehicleId: vehicle.id,
        brokerId: assignments.brokerId,
        customerId: assignments.customerId,
        amount: new Prisma.Decimal(amount),
        status,
        source: BidSource.sync,
        auctionAccountId,
      },
    });
    await context.maybeNotifyBrokerAboutSyncedBid({
      bidId: createdBid.id,
      brokerId: assignments.brokerId,
      vehicleId: vehicle.id,
      lotNumber,
      amount,
      status,
    });
    bidsCreated += 1;
  }

  context.logger.log(
    `Copart sync persistence summary for ${auctionAccountId}: ${JSON.stringify({
      rows: syncableRows.length,
      skippedRows,
      duplicateRowsWithinPage,
      duplicateLotsWithinPage: Array.from(duplicateLotsWithinPage).slice(0, 10),
      overlappingRowsAcrossPages,
      overlappingLotsAcrossPages: Array.from(overlappingLotsAcrossPages).slice(0, 10),
      vehiclesCreated,
      vehiclesUpdated,
      bidsCreated,
      bidsSkipped,
    })}`,
  );

  return {
    synced: true,
    dealerId,
    brokerId: assignments.brokerId,
    customerId: assignments.customerId,
    brokerCode: assignments.brokerCode,
    customerCode: assignments.customerCode,
    vehiclesCreated,
    vehiclesUpdated,
    bidsCreated,
    bidsSkipped,
    skippedRows,
    warnings: Array.from(new Set(warnings)).slice(0, 10),
  };
}
