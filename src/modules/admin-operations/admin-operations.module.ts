import { Module } from '@nestjs/common';

import { AuctionAccountsModule } from '../auction-accounts/auction-accounts.module';
import { QueueModule } from '../queue/queue.module';

import { AdminOperationsController } from './admin-operations.controller';
import { AdminOperationsService } from './admin-operations.service';

@Module({
  imports: [QueueModule, AuctionAccountsModule],
  controllers: [AdminOperationsController],
  providers: [AdminOperationsService],
  exports: [AdminOperationsService],
})
export class AdminOperationsModule {}