import { Logger } from '@nestjs/common';

import type { EmailOutboxService } from '../notifications/email-outbox.service';

import { EmailOutboxCronService } from './email-outbox-cron.service';

describe('EmailOutboxCronService', () => {
  let emailOutbox: { deliverPending: jest.Mock };
  let service: EmailOutboxCronService;
  const originalSchedulerEnabled = process.env.SCHEDULER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    emailOutbox = { deliverPending: jest.fn().mockResolvedValue({ sent: 0 }) };
    service = new EmailOutboxCronService(emailOutbox as unknown as EmailOutboxService);
    delete process.env.SCHEDULER_ENABLED;
  });

  afterEach(() => {
    if (originalSchedulerEnabled === undefined) delete process.env.SCHEDULER_ENABLED;
    else process.env.SCHEDULER_ENABLED = originalSchedulerEnabled;
    jest.restoreAllMocks();
  });

  it('delivers pending emails', async () => {
    emailOutbox.deliverPending.mockResolvedValue({ sent: 3 });

    await service.deliverPending();

    expect(emailOutbox.deliverPending).toHaveBeenCalledTimes(1);
    expect(Logger.prototype.log).toHaveBeenCalledWith('Delivered 3 queued email(s)');
  });

  it('stays quiet when nothing was sent', async () => {
    await service.deliverPending();

    expect(Logger.prototype.log).not.toHaveBeenCalled();
  });

  it('does nothing when the scheduler is disabled', async () => {
    process.env.SCHEDULER_ENABLED = 'false';

    await service.deliverPending();

    expect(emailOutbox.deliverPending).not.toHaveBeenCalled();
  });
});
