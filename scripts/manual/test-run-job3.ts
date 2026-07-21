import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { CopartSessionService } from './src/modules/auction-accounts/copart-session.service';
import { PrismaService } from './src/database/prisma.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const svc = app.get(CopartSessionService);
  const prisma = app.get(PrismaService);

  const account = await prisma.auctionAccount.findFirst({ where: { status: 'active' } });
  if (!account) return console.log('No active account');

  console.log('Testing sync for account', account.email);
  try {
    const result = await svc.runForAccount(account.id, {
      id: 'test',
      dealerId: account.dealerId,
      role: 'admin',
    } as any);
    console.log('Result:', result);
  } catch (e) {
    console.error(e);
  }

  await app.close();
}
main().catch(console.log);
