import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

import { Sentry } from './sentry.bootstrap';

/**
 * Forwards unhandled exceptions to Sentry (4xx skipped — those are
 * client errors and would just create noise).
 */
@Catch()
export class SentryExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(SentryExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : 500;

    if (!isHttp || status >= 500) {
      try {
        Sentry.captureException(exception);
      } catch (err) {
        this.logger.error('Failed to report exception to Sentry', err as Error);
      }
    }

    super.catch(exception, host);
  }
}
