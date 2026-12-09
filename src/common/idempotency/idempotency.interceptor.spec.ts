import { CallHandler, ConflictException, ExecutionContext, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { firstValueFrom, of, throwError } from 'rxjs';

import { RedisCacheService } from '../redis/redis-cache.service';

import { IdempotencyInterceptor } from './idempotency.interceptor';

interface ContextOptions {
  type?: string;
  method?: string;
  headers?: Record<string, string>;
  url?: string;
  routePath?: string;
  userId?: string;
  statusCode?: number;
}

describe('IdempotencyInterceptor', () => {
  const handler = function handler() {};
  const controller = class Controller {};

  let redisSet: jest.Mock;
  let cache: {
    getClient: jest.Mock;
    set: jest.Mock;
    get: jest.Mock;
    del: jest.Mock;
  };
  let reflector: { getAllAndOverride: jest.Mock };
  let interceptor: IdempotencyInterceptor;
  let next: { handle: jest.Mock };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    redisSet = jest.fn();
    cache = {
      getClient: jest.fn(() => ({ set: redisSet })),
      set: jest.fn().mockResolvedValue(undefined),
      get: jest.fn(),
      del: jest.fn().mockResolvedValue(undefined),
    };
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) };
    interceptor = new IdempotencyInterceptor(
      reflector as unknown as Reflector,
      cache as unknown as RedisCacheService,
    );
    next = { handle: jest.fn(() => of({ ok: true })) };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const createContext = (options: ContextOptions = {}) => {
    const req = {
      method: options.method ?? 'POST',
      headers: options.headers ?? {},
      url: options.url ?? '/api/orders',
      route: options.routePath ? { path: options.routePath } : undefined,
      user: options.userId ? { id: options.userId } : undefined,
    } as unknown as Request;
    const res = {
      statusCode: options.statusCode ?? 201,
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn(),
    } as unknown as Response;
    const context = {
      getType: () => options.type ?? 'http',
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
      getHandler: () => handler,
      getClass: () => controller,
    } as unknown as ExecutionContext;
    return { context, req, res };
  };

  it('passes through non-HTTP contexts without touching Redis', async () => {
    const { context } = createContext({ type: 'rpc' });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).resolves.toEqual({
      ok: true,
    });
    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(cache.getClient).not.toHaveBeenCalled();
  });

  it('passes through safe methods even when a key is supplied', async () => {
    const { context } = createContext({
      method: 'GET',
      headers: { 'idempotency-key': 'abcdefgh1234' },
    });

    await firstValueFrom(interceptor.intercept(context, next as CallHandler));

    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(cache.getClient).not.toHaveBeenCalled();
  });

  it('passes through unsafe methods when no key header is present', async () => {
    const { context } = createContext({ method: 'POST' });

    await firstValueFrom(interceptor.intercept(context, next as CallHandler));

    expect(next.handle).toHaveBeenCalledTimes(1);
    expect(cache.getClient).not.toHaveBeenCalled();
  });

  it('rejects keys that fail the charset/length pattern', async () => {
    const { context } = createContext({ headers: { 'idempotency-key': 'short' } });

    expect(() => interceptor.intercept(context, next as CallHandler)).toThrow(
      new ConflictException('Invalid Idempotency-Key: must be 8-128 chars of [A-Za-z0-9_-]'),
    );
    expect(next.handle).not.toHaveBeenCalled();
    expect(cache.getClient).not.toHaveBeenCalled();
  });

  it('scopes the reservation key per method, user and route', async () => {
    redisSet.mockResolvedValue('OK');
    const { context } = createContext({
      method: 'patch',
      headers: { 'idempotency-key': ' abcdefgh1234 ' },
      routePath: '/api/orders/:id',
      userId: 'user-1',
    });

    await firstValueFrom(interceptor.intercept(context, next as CallHandler));

    expect(redisSet).toHaveBeenCalledWith(
      'idem:PATCH:user-1:/api/orders/:id:abcdefgh1234',
      '__in_flight__',
      'EX',
      86400,
      'NX',
    );
  });

  it('falls back to the url and an anonymous scope when route/user are missing', async () => {
    redisSet.mockResolvedValue('OK');
    const { context } = createContext({
      method: 'POST',
      headers: { 'idempotency-key': 'abcdefgh1234' },
      url: '/api/checkout',
    });

    await firstValueFrom(interceptor.intercept(context, next as CallHandler));

    expect(redisSet.mock.calls[0][0]).toBe('idem:POST:anon:/api/checkout:abcdefgh1234');
  });

  it('caches the handler response and status after winning the reservation', async () => {
    redisSet.mockResolvedValue('OK');
    const { context } = createContext({
      statusCode: 201,
      headers: { 'idempotency-key': 'abcdefgh1234' },
    });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).resolves.toEqual({ ok: true });

    expect(cache.set).toHaveBeenCalledWith(
      'idem:POST:anon:/api/orders:abcdefgh1234',
      JSON.stringify({ status: 201, body: { ok: true } }),
      86400,
    );
  });

  it('releases the reservation when the handler errors', async () => {
    redisSet.mockResolvedValue('OK');
    const failure = new Error('boom');
    next.handle.mockReturnValue(throwError(() => failure));
    const { context } = createContext({ headers: { 'idempotency-key': 'abcdefgh1234' } });

    await expect(firstValueFrom(interceptor.intercept(context, next as CallHandler))).rejects.toBe(
      failure,
    );

    expect(cache.del).toHaveBeenCalledWith('idem:POST:anon:/api/orders:abcdefgh1234');
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('replays a cached response with its status and replay header', async () => {
    redisSet.mockResolvedValue(null);
    cache.get.mockResolvedValue(JSON.stringify({ status: 409, body: { error: 'conflict' } }));
    const { context, res } = createContext({ headers: { 'idempotency-key': 'abcdefgh1234' } });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).resolves.toEqual({ error: 'conflict' });

    expect(next.handle).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.setHeader).toHaveBeenCalledWith('Idempotent-Replayed', 'true');
  });

  it('returns 409 for a duplicate while the original request is in flight', async () => {
    redisSet.mockResolvedValue(null);
    cache.get.mockResolvedValue('__in_flight__');
    const { context } = createContext({ headers: { 'idempotency-key': 'abcdefgh1234' } });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).rejects.toThrow('Duplicate request: Idempotency-Key already in use.');
  });

  it('uses the opt-in in-flight message when the handler is @Idempotent', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    redisSet.mockResolvedValue(null);
    cache.get.mockResolvedValue('__in_flight__');
    const { context } = createContext({ headers: { 'idempotency-key': 'abcdefgh1234' } });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).rejects.toThrow('Idempotent request still in flight; retry shortly.');
  });

  it('returns 409 when the cached payload is corrupted', async () => {
    redisSet.mockResolvedValue(null);
    cache.get.mockResolvedValue('not-json{');
    const { context } = createContext({ headers: { 'idempotency-key': 'abcdefgh1234' } });

    await expect(
      firstValueFrom(interceptor.intercept(context, next as CallHandler)),
    ).rejects.toThrow('Cached idempotent response is corrupted.');
  });
});
