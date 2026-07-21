import { Module, forwardRef } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QueueModule } from '../queue/queue.module';

import { AuctionAccountAccessGrantsController } from './auction-account-access-grants.controller';
import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';
import { AuctionAccountsController } from './auction-accounts.controller';
import { AuctionAccountsService } from './auction-accounts.service';
import { BrowserlessCapacityService } from './browserless-capacity.service';
import { CopartLiveBrowserlessViewerService } from './copart-live-browserless-viewer.service';
import { CopartLiveProxyController } from './copart-live-proxy.controller';
import { CopartLiveProxyService } from './copart-live-proxy.service';
import { CopartSessionService } from './copart-session.service';
import { OxylabsScraperService } from './oxylabs-scraper.service';

@Module({
  imports: [DatabaseModule, NotificationsModule, ActivityModule, forwardRef(() => QueueModule)],
  controllers: [
    AuctionAccountsController,
    AuctionAccountAccessGrantsController,
    CopartLiveProxyController,
  ],
  providers: [
    AuctionAccountsService,
    AuctionAccountAccessGrantsService,
    BrowserlessCapacityService,
    CopartSessionService,
    CopartLiveProxyService,
    CopartLiveBrowserlessViewerService,
    OxylabsScraperService,
  ],
  exports: [
    AuctionAccountsService,
    AuctionAccountAccessGrantsService,
    BrowserlessCapacityService,
    CopartSessionService,
    CopartLiveProxyService,
    CopartLiveBrowserlessViewerService,
    OxylabsScraperService,
  ],
})
export class AuctionAccountsModule {}
