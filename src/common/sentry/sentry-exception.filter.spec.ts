import {
  ArgumentsHost,
  BadRequestException,
  HttpServer,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { Sentry } from './sentry.bootstrap';
import { SentryExceptionFilter } from './sentry-exception.filter';

jest.mock('./sentry.bootstrap', () => ({ Sentry: { captureException: jest.fn() } }));

describe('SentryExceptionFilter', () => {
  const captureException = Sentry.captureException as unknown as jest.Mock;

  let reply: jest.Mock;
  let response: { headersSent: boolean };
  let host: ArgumentsHost;
  let filter: SentryExceptionFilter;

  beforeEach(() => {
    captureException.mockReset();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    reply = jest.fn();
    const adapter = {
      reply,
      isHeadersSent: jest.fn(() => false),
      end: jest.fn(),
    } as unknown as HttpServer;
    response = { headersSent: false };
    host = {
      switchToHttp: () => ({
        getRequest: () => ({}),
        getResponse: () => response,
      }),
      getArgByIndex: (index: number) => (index === 1 ? response : {}),
    } as unknown as ArgumentsHost;
    filter = new SentryExceptionFilter(adapter);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports 5xx exceptions to Sentry and still replies', () => {
    filter.catch(new InternalServerErrorException('oops'), host);

    expect(captureException).toHaveBeenCalledWith(expect.any(InternalServerErrorException));
    expect(reply).toHaveBeenCalledWith(response, expect.anything(), 500);
  });

  it('skips Sentry for client errors but still replies', () => {
    filter.catch(new BadRequestException('bad'), host);
    filter.catch(new NotFoundException('missing'), host);

    expect(captureException).not.toHaveBeenCalled();
    expect(reply).toHaveBeenNthCalledWith(1, response, expect.anything(), 400);
    expect(reply).toHaveBeenNthCalledWith(2, response, expect.anything(), 404);
  });

  it('reports unknown errors as 500s', () => {
    const error = new Error('kaboom');

    filter.catch(error, host);

    expect(captureException).toHaveBeenCalledWith(error);
    expect(reply).toHaveBeenCalledWith(
      response,
      { statusCode: 500, message: 'Internal server error' },
      500,
    );
  });

  it('logs when Sentry itself fails and keeps handling the request', () => {
    captureException.mockImplementation(() => {
      throw new Error('sentry down');
    });

    expect(() => filter.catch(new Error('kaboom'), host)).not.toThrow();

    expect(Logger.prototype.error).toHaveBeenCalledWith(
      'Failed to report exception to Sentry',
      expect.any(Error),
    );
    expect(reply).toHaveBeenCalledWith(
      response,
      { statusCode: 500, message: 'Internal server error' },
      500,
    );
  });
});
