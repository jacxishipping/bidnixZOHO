import { Module, forwardRef } from '@nestjs/common';

import { AccessResolutionModule } from '../access-resolution/access-resolution.module';
import { ActivityModule } from '../activity/activity.module';
import { LiveBiddingModule } from '../live-bidding/live-bidding.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QueueModule } from '../queue/queue.module';

import { BidsController } from './bids.controller';
import { BidsService } from './bids.service';

@Module({
  imports: [
    AccessResolutionModule,
    NotificationsModule,
    LiveBiddingModule,
    ActivityModule,
    forwardRef(() => QueueModule),
  ],
  controllers: [BidsController],
  providers: [BidsService],
  exports: [BidsService],
})
export class BidsModule {}
