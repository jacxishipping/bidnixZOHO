import type { IncomingMessage, ServerResponse } from 'http';

import { buildLoggerOptions } from './logger.config';

interface LoggerHttpOptions {
  level: string;
  genReqId: (req: IncomingMessage, res: ServerResponse) => string;
  customProps: () => Record<string, unknown>;
  customLogLevel: (req: unknown, res: ServerResponse, err?: Error) => string;
  serializers: {
    req: (
      req: IncomingMessage & { id?: string; remoteAddress?: string },
    ) => Record<string, unknown>;
    res: (res: ServerResponse) => Record<string, unknown>;
  };
  redact: { paths: string[]; censor: string };
  transport?: { target: string; options: Record<string, unknown> };
}

function buildLoggerHttpOptions(nodeEnv = 'production'): LoggerHttpOptions {
  const params = buildLoggerOptions({ level: 'debug', nodeEnv, release: '1.0.0' });
  return params.pinoHttp as unknown as LoggerHttpOptions;
}

function createRequest(headers: Record<string, string | string[]> = {}): IncomingMessage {
  return { headers, method: 'GET', url: '/api/things' } as unknown as IncomingMessage;
}

function createResponse(): ServerResponse {
  return { statusCode: 200, setHeader: jest.fn() } as unknown as ServerResponse;
}

describe('buildLoggerOptions', () => {
  it('keeps JSON logging in production', () => {
    const pinoHttp = buildLoggerHttpOptions('production');

    expect(pinoHttp.level).toBe('debug');
    expect(pinoHttp.transport).toBeUndefined();
  });

  it('pretty-prints outside production', () => {
    const pinoHttp = buildLoggerHttpOptions('development');

    expect(pinoHttp.transport).toEqual({
      target: 'pino-pretty',
      options: {
        colorize: true,
        singleLine: true,
        translateTime: 'SYS:HH:MM:ss.l',
        ignore: 'pid,hostname,req.headers,res.headers',
      },
    });
  });

  it('redacts secret-bearing fields', () => {
    const pinoHttp = buildLoggerHttpOptions();

    expect(pinoHttp.redact.censor).toBe('[redacted]');
    expect(pinoHttp.redact.paths).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.refreshToken',
      ]),
    );
  });

  it('reuses a trimmed inbound request id and echoes it back', () => {
    const pinoHttp = buildLoggerHttpOptions();
    const res = createResponse();

    const id = pinoHttp.genReqId(createRequest({ 'x-request-id': '  abc-123  ' }), res);

    expect(id).toBe('abc-123');
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', 'abc-123');
  });

  it('takes the first value of an array request id header', () => {
    const pinoHttp = buildLoggerHttpOptions();
    const res = createResponse();

    const id = pinoHttp.genReqId(createRequest({ 'x-request-id': ['first', 'second'] }), res);

    expect(id).toBe('first');
  });

  it('generates a UUID when the header is missing or blank', () => {
    const pinoHttp = buildLoggerHttpOptions();
    const res = createResponse();

    const missing = pinoHttp.genReqId(createRequest(), res);
    const blank = pinoHttp.genReqId(createRequest({ 'x-request-id': '   ' }), res);

    expect(missing).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(blank).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(missing).not.toBe(blank);
  });

  it('stamps the release on every log entry', () => {
    const pinoHttp = buildLoggerHttpOptions();

    expect(pinoHttp.customProps()).toEqual({ release: '1.0.0' });
  });

  it.each([
    [200, undefined, 'info'],
    [400, undefined, 'warn'],
    [404, undefined, 'warn'],
    [500, undefined, 'error'],
    [200, new Error('boom'), 'error'],
  ])('maps status %s (error: %s) to %s', (statusCode, err, expected) => {
    const pinoHttp = buildLoggerHttpOptions();

    expect(
      pinoHttp.customLogLevel({}, { statusCode } as ServerResponse, err as Error | undefined),
    ).toBe(expected);
  });

  it('serializes requests without leaking headers', () => {
    const pinoHttp = buildLoggerHttpOptions();
    const req = createRequest({ 'user-agent': 'x'.repeat(300) });

    const serialized = pinoHttp.serializers.req(
      Object.assign(req, { id: 'req-1', remoteAddress: '127.0.0.1' }),
    );

    expect(serialized).toEqual({
      id: 'req-1',
      method: 'GET',
      url: '/api/things',
      remoteAddress: '127.0.0.1',
      userAgent: 'x'.repeat(200),
    });
  });

  it('serializes the response status code', () => {
    const pinoHttp = buildLoggerHttpOptions();

    expect(pinoHttp.serializers.res({ statusCode: 418 } as ServerResponse)).toEqual({
      statusCode: 418,
    });
  });
});
