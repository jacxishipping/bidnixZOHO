import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';

import { AuctionAccountsModule } from '../auction-accounts/auction-accounts.module';
import { LiveBiddingModule } from '../live-bidding/live-bidding.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { DatabaseModule } from '../../database/database.module';

import { QUEUE_NAMES } from './queue.constants';
import { CopartBidProcessor } from './copart-bid.processor';
import { AuctionSyncProcessor } from './auction-sync.processor';
import { QueueService } from './queue.service';

const queueProcessorProviders =
  process.env.QUEUE_WORKERS_ENABLED === 'false' ? [] : [CopartBidProcessor, AuctionSyncProcessor];

@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUE_NAMES.COPART_BID }),
    BullModule.registerQueue({ name: QUEUE_NAMES.AUCTION_SYNC }),
    forwardRef(() => AuctionAccountsModule),
    LiveBiddingModule,
    NotificationsModule,
    DatabaseModule,
  ],
  providers: [...queueProcessorProviders, QueueService],
  exports: [QueueService],
})
export class QueueModule {}
