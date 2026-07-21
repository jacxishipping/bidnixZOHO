import { Module } from '@nestjs/common';

import { AppConfigModule } from '../../config/config.module';
import { DatabaseModule } from '../../database/database.module';

import { EmailService } from './email.service';
import { EmailOutboxService } from './email-outbox.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [AppConfigModule, DatabaseModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, EmailService, EmailOutboxService],
  exports: [NotificationsService, EmailService, EmailOutboxService],
})
export class NotificationsModule {}
