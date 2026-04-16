import { Module, forwardRef } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QueueModule } from '../queue/queue.module';

import { AuctionAccountAccessGrantsController } from './auction-account-access-grants.controller';
import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';
import { AuctionAccountsController } from './auction-accounts.controller';
import { AuctionAccountsService } from './auction-accounts.service';
import { CopartSessionService } from './copart-session.service';

@Module({
  imports: [DatabaseModule, NotificationsModule, ActivityModule, forwardRef(() => QueueModule)],
  controllers: [AuctionAccountsController, AuctionAccountAccessGrantsController],
  providers: [AuctionAccountsService, AuctionAccountAccessGrantsService, CopartSessionService],
  exports: [AuctionAccountsService, AuctionAccountAccessGrantsService, CopartSessionService],
})
export class AuctionAccountsModule {}
