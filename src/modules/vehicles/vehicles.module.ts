import { Module } from '@nestjs/common';

import { AuctionAccountsModule } from '../auction-accounts/auction-accounts.module';

import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

@Module({
  imports: [AuctionAccountsModule],
  controllers: [VehiclesController],
  providers: [VehiclesService],
  exports: [VehiclesService],
})
export class VehiclesModule {}
