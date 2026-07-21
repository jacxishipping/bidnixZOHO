import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { EmailOutboxService } from '../notifications/email-outbox.service';

@Injectable()
export class EmailOutboxCronService {
  private readonly logger = new Logger(EmailOutboxCronService.name);

  constructor(private readonly emailOutbox: EmailOutboxService) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'email-outbox-delivery' })
  async deliverPending() {
    if (process.env.SCHEDULER_ENABLED === 'false') return;
    const result = await this.emailOutbox.deliverPending();
    if (result.sent) this.logger.log(`Delivered ${result.sent} queued email(s)`);
  }
}
