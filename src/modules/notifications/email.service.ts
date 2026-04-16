import { Injectable, Logger } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';

import { AppConfigService } from '../../config/app-config.service';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: AppConfigService) {
    const smtpHost = this.config.smtpHost;
    if (smtpHost) {
      this.transporter = createTransport({
        host: smtpHost,
        port: this.config.smtpPort,
        secure: this.config.smtpSecure,
        auth: {
          user: this.config.smtpUser,
          pass: this.config.smtpPass,
        },
      });
      this.logger.log(`Email transport configured via ${smtpHost}:${this.config.smtpPort}`);
    } else {
      this.logger.warn('SMTP not configured — email notifications disabled');
    }
  }

  async send(to: string, subject: string, html: string): Promise<boolean> {
    if (!this.transporter) {
      this.logger.debug(`Email skipped (no SMTP): to=${to} subject="${subject}"`);
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.config.smtpFrom,
        to,
        subject,
        html,
      });
      this.logger.log(`Email sent to ${to}: "${subject}"`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown email error';
      this.logger.error(`Email delivery failed: ${message}`);
      return false;
    }
  }
}
