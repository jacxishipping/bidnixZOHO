/**
 * Backfill AuctionAccountAccessGrant for brokers who don't have an active grant
 * for their dealer's auction accounts.
 * Run: npx ts-node --project tsconfig.backend.json scripts/backfill-access-grants.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const brokers = await prisma.broker.findMany({
    select: { id: true, dealerId: true },
  });

  console.log(`Processing ${brokers.length} brokers...`);

  let created = 0;

  for (const broker of brokers) {
    const accounts = await prisma.auctionAccount.findMany({
      where: { dealerId: broker.dealerId, deletedAt: null },
      select: { id: true, dealerId: true },
    });

    for (const account of accounts) {
      const existing = await prisma.auctionAccountAccessGrant.findFirst({
        where: {
          auctionAccountId: account.id,
          brokerId: broker.id,
          status: 'active',
        },
        select: { id: true },
      });

      if (!existing) {
        await prisma.auctionAccountAccessGrant.create({
          data: {
            auctionAccountId: account.id,
            dealerId: broker.dealerId,
            brokerId: broker.id,
            status: 'active',
            canViewLiveBids: true,
            canPlacePreBids: true,
            canPlaceLiveBids: true,
            canViewInvoices: true,
            canViewPayments: true,
            hideAuctionCredentials: true,
            hideMaxBidFromCustomer: true,
            requireLogoutCode: false,
          },
        });
        created++;
      }
    }
  }

  console.log(`Created ${created} broker access grants.`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
