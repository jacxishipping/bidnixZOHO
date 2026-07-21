import * as dotenv from 'dotenv';
dotenv.config();
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const acc = await prisma.auctionAccount.findUnique({
    where: { id: 'f7cdc414-debf-41f2-b450-4a230915906c' },
  });
  console.log(JSON.stringify(acc?.lastRunDetails, null, 2));
}
main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
