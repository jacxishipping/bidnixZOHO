import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { CopartSessionService } from './src/modules/auction-accounts/copart-session.service';
import { PrismaService } from './src/database/prisma.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const copartSvc = app.get(CopartSessionService);
  const prisma = app.get(PrismaService);

  // Pick a dealer that has an account, assume ID 1 or find any
  const dealer = await prisma.dealer.findFirst({ where: { auctionAccounts: { some: {} } } });
  if (!dealer) {
    console.log('No dealer with accounts');
    return;
  }
  const account = await prisma.auctionAccount.findFirst({
    where: { dealerId: dealer.id, status: 'active' },
  });

  console.log('Testing sync for account', account.email);
  try {
    const result = await copartSvc.refreshSession(account.id, account.dealerId, 'sync-only');
    console.log('Result:', result);
  } catch (e) {
    console.error(e);
  }

  const liveLanesCount = await prisma.auctionVehicleSnapshot.count({ where: { vehicleId: null } });
  console.log('Orphans snapshots (lanes):', liveLanesCount);

  await app.close();
}
main().catch(console.log);
