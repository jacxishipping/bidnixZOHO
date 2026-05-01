/**
 * Backfill Invoice records for Purchase records that don't have a linked invoice.
 * Run: npx ts-node --project tsconfig.backend.json scripts/backfill-invoices.ts
 */

import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const purchases = await prisma.purchase.findMany({
    where: {
      invoice: null,
    },
    select: {
      id: true,
      dealerId: true,
      brokerId: true,
      customerId: true,
      vehicleId: true,
      auctionAccountId: true,
      finalPrice: true,
      vehicle: {
        select: { auctionAccountId: true },
      },
    },
  });

  console.log(`Found ${purchases.length} purchases without a linked invoice.`);

  let created = 0;

  for (const purchase of purchases) {
    const resolvedAccountId = purchase.auctionAccountId ?? purchase.vehicle?.auctionAccountId;

    if (!resolvedAccountId) {
      console.warn(`Skipping purchase ${purchase.id}: no auctionAccountId available.`);
      continue;
    }

    if (!purchase.finalPrice) {
      console.warn(`Skipping purchase ${purchase.id}: no finalPrice to use as invoice total.`);
      continue;
    }

    await prisma.invoice.create({
      data: {
        dealerId: purchase.dealerId,
        auctionAccountId: resolvedAccountId,
        purchaseId: purchase.id,
        vehicleId: purchase.vehicleId,
        brokerId: purchase.brokerId,
        customerId: purchase.customerId,
        status: 'draft',
        total: new Prisma.Decimal(Number(purchase.finalPrice)),
      },
    });
    created++;
  }

  console.log(`Created ${created} draft invoices from purchases.`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
