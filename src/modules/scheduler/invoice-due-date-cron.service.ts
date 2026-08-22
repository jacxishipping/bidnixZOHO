import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { InvoicesService } from '../invoices/invoices.service';

@Injectable()
export class InvoiceDueDateCronService {
  private readonly logger = new Logger(InvoiceDueDateCronService.name);

  constructor(private readonly invoicesService: InvoicesService) {}

  @Cron(CronExpression.EVERY_HOUR, { name: 'invoice-due-date-reconciliation' })
  async reconcilePastDueInvoices() {
    if (process.env.SCHEDULER_ENABLED === 'false') return;

    const markedOverdue = await this.invoicesService.markPastDueInvoices();
    if (markedOverdue > 0) {
      this.logger.log(`Marked ${markedOverdue} invoice(s) as overdue`);
    }
  }
}
