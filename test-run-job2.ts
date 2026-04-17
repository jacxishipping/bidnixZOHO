import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { AuctionAccountsService } from './src/modules/auction-accounts/auction-accounts.service';
import { PrismaService } from './src/database/prisma.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const svc = app.get(AuctionAccountsService);
  const prisma = app.get(PrismaService);
  
  const account = await prisma.auctionAccount.findFirst({ where: { status: 'active' }});
  if (!account) return console.log("No active account");
  
  console.log("Testing sync for account", account.email);
  try {
     const result = await svc.syncCopartData(account.dealerId, account.id, 'sync-only');
     console.log("Result:", result);
  } catch (e) {
     console.error(e);
  }
  
  const liveLanesCount = await prisma.copartLiveFeed.count();
  console.log('Feeds:', liveLanesCount);
  
  await app.close();
}
main().catch(console.log);
