import { Module, forwardRef } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QueueModule } from '../queue/queue.module';

import { AuctionAccountAccessGrantsController } from './auction-account-access-grants.controller';
import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';
import { AuctionAccountsController } from './auction-accounts.controller';
import { AuctionAccountsService } from './auction-accounts.service';
import { CopartLiveProxyController } from './copart-live-proxy.controller';
import { CopartLiveProxyService } from './copart-live-proxy.service';
import { CopartSessionService } from './copart-session.service';

@Module({
  imports: [DatabaseModule, NotificationsModule, ActivityModule, forwardRef(() => QueueModule)],
  controllers: [AuctionAccountsController, AuctionAccountAccessGrantsController, CopartLiveProxyController],
  providers: [AuctionAccountsService, AuctionAccountAccessGrantsService, CopartSessionService, CopartLiveProxyService],
  exports: [AuctionAccountsService, AuctionAccountAccessGrantsService, CopartSessionService, CopartLiveProxyService],
})
export class AuctionAccountsModule {}
