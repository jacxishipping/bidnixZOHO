import 'dotenv/config';

import {
  AccessGrantStatus,
  ActivityEventType,
  BidStatus,
  InvoiceStatus,
  PrismaClient,
} from '@prisma/client';

const prisma = new PrismaClient();

const summary = {
  customerPoliciesCreated: 0,
  baselineAccessGrantsCreated: 0,
  vehicleAccountLinksBackfilled: 0,
  purchaseAccountLinksBackfilled: 0,
  invoicesBackfilled: 0,
  bidActivitiesBackfilled: 0,
  purchaseActivitiesBackfilled: 0,
};

async function backfillVehicleAuctionAccounts() {
  const vehicles = await prisma.vehicle.findMany({
    where: {
      auctionAccountId: null,
    },
    select: {
      id: true,
      dealerId: true,
    },
  });

  for (const vehicle of vehicles) {
    const latestBid = await prisma.bid.findFirst({
      where: {
        vehicleId: vehicle.id,
        auctionAccountId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      select: { auctionAccountId: true },
    });

    const latestInvoice = !latestBid
      ? await prisma.invoice.findFirst({
          where: {
            vehicleId: vehicle.id,
            auctionAccountId: { not: null },
          },
          orderBy: { createdAt: 'desc' },
          select: { auctionAccountId: true },
        })
      : null;

    const fallbackAccount =
      !latestBid && !latestInvoice
        ? await prisma.auctionAccount.findFirst({
            where: { dealerId: vehicle.dealerId },
            orderBy: [{ lastRunAt: 'desc' }, { createdAt: 'asc' }],
            select: { id: true },
          })
        : null;

    const auctionAccountId =
      latestBid?.auctionAccountId ?? latestInvoice?.auctionAccountId ?? fallbackAccount?.id ?? null;

    if (!auctionAccountId) {
      continue;
    }

    await prisma.vehicle.update({
      where: { id: vehicle.id },
      data: { auctionAccountId },
    });

    summary.vehicleAccountLinksBackfilled += 1;
  }
}

async function backfillPurchaseAuctionAccounts() {
  const purchases = await prisma.purchase.findMany({
    where: {
      auctionAccountId: null,
    },
    select: {
      id: true,
      vehicle: {
        select: {
          auctionAccountId: true,
        },
      },
    },
  });

  for (const purchase of purchases) {
    if (!purchase.vehicle?.auctionAccountId) {
      continue;
    }

    await prisma.purchase.update({
      where: { id: purchase.id },
      data: { auctionAccountId: purchase.vehicle.auctionAccountId },
    });

    summary.purchaseAccountLinksBackfilled += 1;
  }
}

function getBidActivityType(status: BidStatus): ActivityEventType {
  if (status === BidStatus.pending) {
    return ActivityEventType.bid_requested;
  }

  if (status === BidStatus.submitted) {
    return ActivityEventType.bid_submitted;
  }

  return ActivityEventType.bid_status_changed;
}

async function backfillCustomerPolicies() {
  const customers = await prisma.customer.findMany({
    select: { id: true, dealerId: true },
  });

  for (const customer of customers) {
    const existing = await prisma.customerAccountPolicy.findUnique({
      where: { customerId: customer.id },
      select: { id: true },
    });

    if (existing) {
      continue;
    }

    await prisma.customerAccountPolicy.create({
      data: {
        customerId: customer.id,
        dealerId: customer.dealerId,
      },
    });

    summary.customerPoliciesCreated += 1;
  }
}

async function backfillBaselineAccessGrants() {
  const accounts = await prisma.auctionAccount.findMany({
    select: { id: true, dealerId: true },
  });

  for (const account of accounts) {
    const existing = await prisma.auctionAccountAccessGrant.findFirst({
      where: {
        auctionAccountId: account.id,
        brokerId: null,
        customerId: null,
      },
      select: { id: true },
    });

    if (existing) {
      continue;
    }

    await prisma.auctionAccountAccessGrant.create({
      data: {
        auctionAccountId: account.id,
        dealerId: account.dealerId,
        status: AccessGrantStatus.active,
        canViewLiveBids: true,
        canPlacePreBids: true,
        canPlaceLiveBids: true,
        canViewInvoices: true,
        canViewPayments: true,
        hideAuctionCredentials: true,
        hideMaxBidFromCustomer: false,
      },
    });

    summary.baselineAccessGrantsCreated += 1;
  }
}

async function backfillInvoicesFromPurchases() {
  const purchases = await prisma.purchase.findMany({
    include: {
      vehicle: {
        select: {
          id: true,
          auctionAccountId: true,
          brokerId: true,
        },
      },
    },
  });

  for (const purchase of purchases) {
    const existing = await prisma.invoice.findUnique({
      where: { purchaseId: purchase.id },
      select: { id: true },
    });

    if (existing) {
      continue;
    }

    await prisma.invoice.create({
      data: {
        dealerId: purchase.dealerId,
        auctionAccountId: purchase.auctionAccountId ?? purchase.vehicle?.auctionAccountId ?? null,
        vehicleId: purchase.vehicleId,
        purchaseId: purchase.id,
        brokerId: purchase.vehicle?.brokerId ?? null,
        customerId: purchase.customerId,
        subtotal: purchase.finalPrice,
        fees: purchase.fees,
        total: purchase.totalCost,
        status: InvoiceStatus.draft,
      },
    });

    summary.invoicesBackfilled += 1;
  }
}

async function backfillBidActivity() {
  const existingBidIds = new Set(
    (
      await prisma.activityEvent.findMany({
        where: { bidId: { not: null } },
        select: { bidId: true },
      })
    )
      .map((entry) => entry.bidId)
      .filter((bidId): bidId is string => Boolean(bidId)),
  );

  const bids = await prisma.bid.findMany({
    include: {
      vehicle: {
        select: {
          dealerId: true,
          lotNumber: true,
        },
      },
    },
  });

  for (const bid of bids) {
    if (existingBidIds.has(bid.id)) {
      continue;
    }

    await prisma.activityEvent.create({
      data: {
        dealerId: bid.vehicle.dealerId,
        brokerId: bid.brokerId,
        customerId: bid.customerId,
        vehicleId: bid.vehicleId,
        bidId: bid.id,
        type: getBidActivityType(bid.status),
        title:
          bid.status === BidStatus.pending
            ? 'Customer bid requested'
            : bid.status === BidStatus.submitted
              ? 'Bid submitted'
              : 'Historical bid status imported',
        body: `Backfilled bid activity for lot ${bid.vehicle.lotNumber}.`,
        metadata: {
          status: bid.status,
          amount: Number(bid.amount),
          lotNumber: bid.vehicle.lotNumber,
          backfilled: true,
        },
        createdAt: bid.createdAt,
      },
    });

    summary.bidActivitiesBackfilled += 1;
  }
}

async function backfillPurchaseActivity() {
  const existingVehicleIds = new Set(
    (
      await prisma.activityEvent.findMany({
        where: {
          type: ActivityEventType.purchase_recorded,
          vehicleId: { not: null },
        },
        select: { vehicleId: true },
      })
    )
      .map((entry) => entry.vehicleId)
      .filter((vehicleId): vehicleId is string => Boolean(vehicleId)),
  );

  const purchases = await prisma.purchase.findMany();

  for (const purchase of purchases) {
    if (existingVehicleIds.has(purchase.vehicleId)) {
      continue;
    }

    await prisma.activityEvent.create({
      data: {
        dealerId: purchase.dealerId,
        customerId: purchase.customerId,
        vehicleId: purchase.vehicleId,
        type: ActivityEventType.purchase_recorded,
        title: 'Historical purchase imported',
        body: `Backfilled purchase activity for vehicle ${purchase.vehicleId}.`,
        metadata: {
          totalCost: Number(purchase.totalCost),
          backfilled: true,
        },
        createdAt: purchase.createdAt,
      },
    });

    summary.purchaseActivitiesBackfilled += 1;
  }
}

async function main() {
  await backfillCustomerPolicies();
  await backfillBaselineAccessGrants();
  await backfillVehicleAuctionAccounts();
  await backfillPurchaseAuctionAccounts();
  await backfillInvoicesFromPurchases();
  await backfillBidActivity();
  await backfillPurchaseActivity();

  console.table(summary);
}

main()
  .catch((error) => {
    console.error('Phase 1 backfill failed');
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
