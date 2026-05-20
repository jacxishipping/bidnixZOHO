import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const feed = await prisma.copartLiveFeed.findFirst();
  if (feed) {
    const data = JSON.parse(feed.extractedData as string);
    const lanes = data.lanes || [];
    for (const lane of lanes) {
      if (lane.key === 'todays-auctions') {
        const rows = lane.rows;
        console.log(rows.slice(0, 10).map((r: any) => r.normalized.lotNumber));
      }
    }
  }
}
main().finally(() => prisma.$disconnect());
