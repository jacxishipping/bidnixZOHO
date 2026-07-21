import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';

import { AppConfigModule } from '../../config/config.module';
import { DatabaseModule } from '../../database/database.module';
import { QueueModule } from '../queue/queue.module';
import { NotificationsModule } from '../notifications/notifications.module';

import { AuctionCronService } from './auction-cron.service';
import { CleanupCronService } from './cleanup-cron.service';
import { EmailOutboxCronService } from './email-outbox-cron.service';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    AppConfigModule,
    DatabaseModule,
    QueueModule,
    NotificationsModule,
  ],
  providers: [AuctionCronService, CleanupCronService, EmailOutboxCronService],
})
export class SchedulerModule {}
