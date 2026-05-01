/**
 * Backfill CustomerAccountPolicy for existing customers who don't have one.
 * Run: npx ts-node --project tsconfig.backend.json scripts/backfill-policies.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const customers = await prisma.customer.findMany({
    where: {
      policy: null,
    },
    select: { id: true, dealerId: true },
  });

  console.log(`Found ${customers.length} customers without a policy.`);

  let created = 0;

  for (const customer of customers) {
    await prisma.customerAccountPolicy.create({
      data: {
        customerId: customer.id,
        dealerId: customer.dealerId,
        allowPreBidding: true,
        allowLiveBidding: true,
        canSeeAuctionName: true,
        canSeeSellerName: true,
        canSeeExactFees: false,
        canSeeMaxBid: false,
        canSeeUnscheduledVehicles: false,
      },
    });
    created++;
  }

  console.log(`Created ${created} default policies.`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
