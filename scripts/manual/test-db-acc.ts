import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const acc = await prisma.auctionAccount.findFirst();
  const snaps = (acc?.lastRunDetails as any).pageSnapshots || [];
  const todays = snaps.find((s: any) => s.key === 'todays-auctions');
  if (todays) {
    console.log('Count:', todays.rows.length);
    console.log('Headers:', todays.headers);
    console.log(
      JSON.stringify(
        todays.rows.slice(0, 3).map((r: any) => r.values),
        null,
        2,
      ),
    );
  }
}
main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
