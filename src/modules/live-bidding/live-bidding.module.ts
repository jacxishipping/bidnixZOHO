import { Module } from '@nestjs/common';

import { LiveBiddingGateway } from './live-bidding.gateway';

@Module({
  providers: [LiveBiddingGateway],
  exports: [LiveBiddingGateway],
})
export class LiveBiddingModule {}
