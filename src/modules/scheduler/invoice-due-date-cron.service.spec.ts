import { Logger } from '@nestjs/common';

import type { InvoicesService } from '../invoices/invoices.service';

import { InvoiceDueDateCronService } from './invoice-due-date-cron.service';

describe('InvoiceDueDateCronService', () => {
  let invoicesService: { markPastDueInvoices: jest.Mock };
  let service: InvoiceDueDateCronService;
  const originalSchedulerEnabled = process.env.SCHEDULER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    invoicesService = { markPastDueInvoices: jest.fn().mockResolvedValue(0) };
    service = new InvoiceDueDateCronService(invoicesService as unknown as InvoicesService);
    delete process.env.SCHEDULER_ENABLED;
  });

  afterEach(() => {
    if (originalSchedulerEnabled === undefined) delete process.env.SCHEDULER_ENABLED;
    else process.env.SCHEDULER_ENABLED = originalSchedulerEnabled;
    jest.restoreAllMocks();
  });

  it('reconciles past-due invoices', async () => {
    invoicesService.markPastDueInvoices.mockResolvedValue(4);

    await service.reconcilePastDueInvoices();

    expect(invoicesService.markPastDueInvoices).toHaveBeenCalledTimes(1);
    expect(Logger.prototype.log).toHaveBeenCalledWith('Marked 4 invoice(s) as overdue');
  });

  it('logs nothing when no invoice changed', async () => {
    await service.reconcilePastDueInvoices();

    expect(Logger.prototype.log).not.toHaveBeenCalled();
  });

  it('does nothing when the scheduler is disabled', async () => {
    process.env.SCHEDULER_ENABLED = 'false';

    await service.reconcilePastDueInvoices();

    expect(invoicesService.markPastDueInvoices).not.toHaveBeenCalled();
  });
});
