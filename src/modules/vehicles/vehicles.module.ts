import { Module } from '@nestjs/common';

import { AuctionAccountsModule } from '../auction-accounts/auction-accounts.module';

import { LotWatchlistController } from './lot-watchlist.controller';
import { PublicVehiclesController } from './public-vehicles.controller';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

@Module({
  imports: [AuctionAccountsModule],
  controllers: [VehiclesController, PublicVehiclesController, LotWatchlistController],
  providers: [VehiclesService],
  exports: [VehiclesService],
})
export class VehiclesModule {}
