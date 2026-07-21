import * as dotenv from 'dotenv';
dotenv.config();
import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { AuctionAccountsService } from './src/modules/auction-accounts/auction-accounts.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const svc = app.get(AuctionAccountsService);
  const prisma = app.get('PrismaService') as any;
  const acc = await prisma.auctionAccount.findUnique({
    where: { id: 'f7cdc414-debf-41f2-b450-4a230915906c' },
    include: { dealer: true },
  });

  try {
    const res = await svc.getCopartLiveFeed({
      id: acc.dealer.ownerId,
      email: 'test',
      role: 'DEALER',
      dealerId: acc.dealerId,
    } as any);
    console.log(JSON.stringify(res, null, 2));
  } catch (e) {
    console.error(e);
  }

  await app.close();
}
bootstrap();
