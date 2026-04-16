import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { AppConfigModule } from '../../config/config.module';
import { DatabaseModule } from '../../database/database.module';
import { QueueModule } from '../queue/queue.module';

import { AuctionCronService } from './auction-cron.service';
import { CleanupCronService } from './cleanup-cron.service';

@Module({
  imports: [ScheduleModule.forRoot(), AppConfigModule, DatabaseModule, QueueModule],
  providers: [AuctionCronService, CleanupCronService],
})
export class SchedulerModule {}
