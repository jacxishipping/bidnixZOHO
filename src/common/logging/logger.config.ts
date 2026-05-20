import { randomUUID } from 'crypto';
import type { Params } from 'nestjs-pino';
import type { IncomingMessage, ServerResponse } from 'http';

/**
 * Shared pino-http / nestjs-pino LoggerModule options.
 *
 * - Pretty-prints in non-production for human readability.
 * - JSON-only in production for Loki / Datadog ingestion.
 * - Redacts common secret-bearing fields.
 * - Stamps a request id (reusing inbound `x-request-id` when present).
 */
export function buildLoggerOptions(opts: {
  level: string;
  nodeEnv: string;
  release: string;
}): Params {
  const isProd = opts.nodeEnv === 'production';

  return {
    pinoHttp: {
      level: opts.level,
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const headerVal = req.headers['x-request-id'];
        const incoming = Array.isArray(headerVal) ? headerVal[0] : headerVal;
        const id = (incoming?.trim() || randomUUID());
        res.setHeader('X-Request-Id', id);
        return id;
      },
      customProps: () => ({ release: opts.release }),
      customLogLevel: (_req, res, err) => {
        const status = res.statusCode;
        if (err || status >= 500) return 'error';
        if (status >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req(req: any) {
          return {
            id: req.id,
            method: req.method,
            url: req.url,
            remoteAddress: req.remoteAddress,
            userAgent:
              typeof req.headers?.['user-agent'] === 'string'
                ? (req.headers['user-agent'] as string).slice(0, 200)
                : undefined,
          };
        },
        res(res: any) {
          return { statusCode: res.statusCode };
        },
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-api-key"]',
          'req.headers["set-cookie"]',
          'res.headers["set-cookie"]',
          '*.password',
          '*.token',
          '*.accessToken',
          '*.refreshToken',
          '*.secret',
        ],
        censor: '[redacted]',
      },
      transport: isProd
        ? undefined
        : {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: true,
              translateTime: 'SYS:HH:MM:ss.l',
              ignore: 'pid,hostname,req.headers,res.headers',
            },
          },
    },
  };
}
