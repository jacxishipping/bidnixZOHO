import { Module } from '@nestjs/common';

import { AppConfigModule } from '../../config/config.module';
import { DatabaseModule } from '../../database/database.module';

import { LiveBiddingGateway } from './live-bidding.gateway';

@Module({
  imports: [DatabaseModule, AppConfigModule],
  providers: [LiveBiddingGateway],
  exports: [LiveBiddingGateway],
})
export class LiveBiddingModule {}
