import { Injectable, Logger } from '@nestjs/common';
import { EmailOutboxStatus, Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service';

import { EmailService } from './email.service';

const MAX_ATTEMPTS = 6;

@Injectable()
export class EmailOutboxService {
  private readonly logger = new Logger(EmailOutboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  enqueueInTransaction(
    transaction: Prisma.TransactionClient,
    message: { userId?: string; to: string; subject: string; html: string },
  ) {
    return transaction.emailOutbox.create({
      data: {
        userId: message.userId,
        to: message.to,
        subject: message.subject,
        html: message.html,
      },
    });
  }

  async deliverPending(limit = 25): Promise<{ sent: number; failed: number }> {
    const messages = await this.prisma.emailOutbox.findMany({
      where: {
        status: { in: [EmailOutboxStatus.pending, EmailOutboxStatus.failed] },
        availableAt: { lte: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    let sent = 0;
    let failed = 0;
    for (const message of messages) {
      const claimed = await this.prisma.emailOutbox.updateMany({
        where: {
          id: message.id,
          status: { in: [EmailOutboxStatus.pending, EmailOutboxStatus.failed] },
          attempts: message.attempts,
          availableAt: { lte: new Date() },
        },
        data: { status: EmailOutboxStatus.sending, attempts: { increment: 1 } },
      });
      if (!claimed.count) continue;

      const delivered = await this.emailService.send(message.to, message.subject, message.html);
      if (delivered) {
        await this.prisma.emailOutbox.update({
          where: { id: message.id },
          data: { status: EmailOutboxStatus.sent, sentAt: new Date(), lastError: null },
        });
        sent += 1;
        continue;
      }

      const attempts = message.attempts + 1;
      const backoffMinutes = Math.min(60, 2 ** Math.min(attempts, 6));
      await this.prisma.emailOutbox.update({
        where: { id: message.id },
        data: {
          status: EmailOutboxStatus.failed,
          availableAt: new Date(Date.now() + backoffMinutes * 60 * 1000),
          lastError: `SMTP delivery failed on attempt ${attempts}`,
        },
      });
      failed += 1;
    }

    if (failed) this.logger.warn(`Email outbox delivery failed for ${failed} message(s)`);
    return { sent, failed };
  }
}
