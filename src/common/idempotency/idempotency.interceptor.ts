import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Observable, from, of, switchMap, tap } from 'rxjs';

import { RedisCacheService } from '../redis/redis-cache.service';

import { IDEMPOTENT_KEY } from './idempotent.decorator';

interface CachedResponse {
  status: number;
  body: unknown;
}

interface AuthedRequest extends Request {
  user?: { id?: string };
}

const HEADER = 'idempotency-key';
const TTL_SECONDS = 60 * 60 * 24; // 24h
const IN_FLIGHT_VALUE = '__in_flight__';
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * Implements RFC-style Idempotency-Key handling for unsafe HTTP methods.
 *
 * For any handler decorated with @Idempotent() (or any POST/PATCH when
 * the client opts in by sending the header), we:
 *
 *   1. Validate the header (length + charset).
 *   2. SETNX a scoped Redis key with a placeholder. If we lose the race,
 *      either replay the cached response or throw 409 while still in flight.
 *   3. Run the handler, then cache the response payload + status code
 *      under the same key with a 24h TTL.
 *
 * The cache key is scoped per-user + method + route so a different user
 * (or a different endpoint) reusing the same key cannot collide.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly cache: RedisCacheService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const res = context.switchToHttp().getResponse<Response>();

    const method = req.method?.toUpperCase();
    const isUnsafe =
      method === 'POST' || method === 'PATCH' || method === 'PUT' || method === 'DELETE';
    if (!isUnsafe) return next.handle();

    const explicitlyOptedIn = this.reflector.getAllAndOverride<boolean>(IDEMPOTENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const rawKey = (req.headers[HEADER] as string | undefined)?.trim();
    if (!rawKey) {
      // Header is optional unless the handler is marked @Idempotent({ required: true })
      return next.handle();
    }

    if (!KEY_PATTERN.test(rawKey)) {
      throw new ConflictException('Invalid Idempotency-Key: must be 8-128 chars of [A-Za-z0-9_-]');
    }

    const userId = req.user?.id ?? 'anon';
    const route = req.route?.path ?? req.url;
    const cacheKey = `idem:${method}:${userId}:${route}:${rawKey}`;

    return from(
      this.cache.getClient().set(cacheKey, IN_FLIGHT_VALUE, 'EX', TTL_SECONDS, 'NX'),
    ).pipe(
      switchMap((reservation) => {
        if (reservation === 'OK') {
          // We won the race — run the handler then cache the result.
          return next.handle().pipe(
            tap({
              next: (body) => {
                const payload: CachedResponse = { status: res.statusCode || 200, body };
                this.cache
                  .set(cacheKey, JSON.stringify(payload), TTL_SECONDS)
                  .catch((err) =>
                    this.logger.warn(`Idempotency cache write failed: ${(err as Error).message}`),
                  );
              },
              error: () => {
                // Free the slot on failure so the client can safely retry.
                this.cache.del(cacheKey).catch(() => undefined);
              },
            }),
          );
        }

        // Lost the race — either replay or 409 while in flight.
        return from(this.cache.get(cacheKey)).pipe(
          switchMap((cached) => {
            if (!cached || cached === IN_FLIGHT_VALUE) {
              if (explicitlyOptedIn) {
                throw new ConflictException('Idempotent request still in flight; retry shortly.');
              }
              throw new ConflictException('Duplicate request: Idempotency-Key already in use.');
            }
            try {
              const parsed = JSON.parse(cached) as CachedResponse;
              res.status(parsed.status);
              res.setHeader('Idempotent-Replayed', 'true');
              return of(parsed.body);
            } catch {
              throw new ConflictException('Cached idempotent response is corrupted.');
            }
          }),
        );
      }),
    );
  }
}
