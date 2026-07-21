import { Module } from '@nestjs/common';

import { RedisCacheModule } from '../../common/redis/redis-cache.module';
import { DatabaseModule } from '../../database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';

import { AuctionAccountsService } from './auction-accounts.service';
import { CopartLiveBrowserlessViewerService } from './copart-live-browserless-viewer.service';
import { CopartLiveProxyService } from './copart-live-proxy.service';
import { CopartSessionService } from './copart-session.service';
import { ViewerAuctionAccountsController } from './viewer-auction-accounts.controller';

@Module({
  imports: [DatabaseModule, RedisCacheModule, NotificationsModule, ActivityModule],
  controllers: [ViewerAuctionAccountsController],
  providers: [
    AuctionAccountsService,
    CopartSessionService,
    CopartLiveProxyService,
    CopartLiveBrowserlessViewerService,
  ],
  exports: [CopartLiveBrowserlessViewerService, CopartLiveProxyService],
})
export class ViewerAuctionAccountsModule {}
