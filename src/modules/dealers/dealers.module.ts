import { Module } from '@nestjs/common';

import { AuthModule } from '../../auth/auth.module';
import { ActivityModule } from '../activity/activity.module';

import { DealersController } from './dealers.controller';
import { DealersService } from './dealers.service';

@Module({
  imports: [ActivityModule, AuthModule],
  controllers: [DealersController],
  providers: [DealersService],
  exports: [DealersService],
})
export class DealersModule {}
