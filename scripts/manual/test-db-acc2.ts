import * as dotenv from 'dotenv';
dotenv.config();
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const accounts = await prisma.auctionAccount.findMany();
  for (const acc of accounts) {
    console.log({
      id: acc.id,
      email: acc.email,
      lastRunAt: acc.lastRunAt,
      lastRunStatus: acc.lastRunStatus,
      lastRunDetailsLength: acc.lastRunDetails ? JSON.stringify(acc.lastRunDetails).length : 0,
    });
  }
}
main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
