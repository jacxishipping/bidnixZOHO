import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { HttpException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { lastValueFrom, of, throwError } from 'rxjs';

import type { PrismaService } from '../../database/prisma.service';
import { AuditInterceptor } from './audit.interceptor';
import type { AuditService } from './audit.service';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const DEALER_ID = '22222222-2222-4222-8222-222222222222';
const ENTITY_ID = '33333333-3333-4333-8333-333333333333';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const handler = () => undefined;
class TestController {}

const createContext = (
  req: Record<string, unknown>,
  res: { statusCode?: number } = { statusCode: 200 },
  type = 'http',
) =>
  ({
    getType: () => type,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => handler,
    getClass: () => TestController,
  }) as unknown as ExecutionContext;

const createRequest = (overrides: Record<string, unknown> = {}) => ({
  method: 'POST',
  path: '/vehicles',
  originalUrl: '/api/vehicles',
  params: {},
  query: {},
  body: {},
  headers: {},
  ip: '10.0.0.1',
  ...overrides,
});

const createHarness = () => {
  const auditService = { write: jest.fn().mockResolvedValue(undefined) };
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) };
  const prisma = { broker: { findUnique: jest.fn() } };
  const interceptor = new AuditInterceptor(
    auditService as unknown as AuditService,
    reflector as unknown as Reflector,
    prisma as unknown as PrismaService,
  );

  return { auditService, reflector, prisma, interceptor };
};

const run = async (
  interceptor: AuditInterceptor,
  context: ExecutionContext,
  result: () => ReturnType<CallHandler['handle']>,
) => lastValueFrom(interceptor.intercept(context, { handle: result } as CallHandler));

describe('AuditInterceptor', () => {
  it('passes through non-HTTP contexts and safe methods without auditing', async () => {
    const { interceptor, auditService } = createHarness();
    const request = createRequest({ method: 'GET' });

    await run(interceptor, createContext(request), () => of({ ok: true }));
    await run(interceptor, createContext(request, undefined, 'rpc'), () => of({ ok: true }));
    await flush();

    expect(auditService.write).not.toHaveBeenCalled();
  });

  it('writes a sanitized success entry with ids and access-control metadata', async () => {
    const { interceptor, auditService, reflector } = createHarness();
    reflector.getAllAndOverride.mockReturnValue({ resource: 'vehicle', action: 'update' });
    const request = createRequest({
      params: { id: ENTITY_ID },
      query: { dealerId: DEALER_ID },
      body: {
        dealerId: DEALER_ID,
        password: 'secret',
        nested: { refreshToken: 'abc' },
        items: Array.from({ length: 30 }, (_, index) => index),
        deep: { a: { b: { c: { d: { e: 'too deep' } } } } },
        jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
        longText: 'x'.repeat(2500),
      },
      headers: { 'user-agent': 'jest' },
      user: { id: ACTOR_ID, role: Role.admin },
    });
    const res = { statusCode: 201 };

    await run(interceptor, createContext(request, res), () =>
      of({ id: ENTITY_ID, dealerId: DEALER_ID }),
    );
    await flush();

    const [entry] = auditService.write.mock.calls[0] as [
      { requestData: Record<string, unknown>; responseData: unknown },
    ];
    const requestData = entry.requestData as Record<string, unknown>;
    const body = requestData.body as Record<string, unknown>;

    expect(auditService.write).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: ACTOR_ID,
        actorRole: Role.admin,
        method: 'POST',
        path: '/api/vehicles',
        resource: 'vehicle',
        action: 'update',
        dealerId: DEALER_ID,
        entityId: ENTITY_ID,
        success: true,
        statusCode: 201,
        ipAddress: '10.0.0.1',
        userAgent: 'jest',
      }),
    );
    expect(body).toMatchObject({
      password: '[REDACTED]',
      nested: { refreshToken: '[REDACTED]' },
      jwt: '[REDACTED_JWT]',
      longText: `${'x'.repeat(2000)}...[TRUNCATED]`,
      deep: { a: { b: { c: '[TRUNCATED]' } } },
    });
    expect(body.items).toHaveLength(25);
    expect(entry.responseData).toEqual({ id: ENTITY_ID, dealerId: DEALER_ID });
  });

  it('redacts auth route responses', async () => {
    const { interceptor, auditService } = createHarness();
    const request = createRequest({ method: 'POST', originalUrl: '/api/auth/login' });

    await run(interceptor, createContext(request), () => of({ accessToken: 'token' }));
    await flush();

    expect(auditService.write).toHaveBeenCalledWith(
      expect.objectContaining({ responseData: { redacted: true } }),
    );
  });

  it('resolves the broker code for broker actors and tolerates lookup failures', async () => {
    const { interceptor, auditService, prisma } = createHarness();
    prisma.broker.findUnique.mockResolvedValue({ brokerCode: 'BR-1' });
    const request = createRequest({ user: { id: ACTOR_ID, role: Role.broker } });

    await run(interceptor, createContext(request), () => of({}));
    await flush();

    expect(prisma.broker.findUnique).toHaveBeenCalledWith({
      where: { userId: ACTOR_ID },
      select: { brokerCode: true },
    });
    expect(auditService.write).toHaveBeenCalledWith(
      expect.objectContaining({ brokerCode: 'BR-1' }),
    );

    prisma.broker.findUnique.mockRejectedValue(new Error('db down'));
    await run(interceptor, createContext(request), () => of({}));
    await flush();

    expect(auditService.write).toHaveBeenLastCalledWith(
      expect.objectContaining({ brokerCode: undefined }),
    );
  });

  it('records HTTP and unknown failures with status codes', async () => {
    const { interceptor, auditService } = createHarness();
    const request = createRequest();

    await expect(
      run(interceptor, createContext(request), () =>
        throwError(() => new HttpException('Nope', 403)),
      ),
    ).rejects.toThrow('Nope');
    await flush();

    expect(auditService.write).toHaveBeenLastCalledWith(
      expect.objectContaining({ success: false, statusCode: 403, errorMessage: 'Nope' }),
    );

    await expect(
      run(interceptor, createContext(request), () => throwError(() => new Error('boom'))),
    ).rejects.toThrow('boom');
    await flush();

    expect(auditService.write).toHaveBeenLastCalledWith(
      expect.objectContaining({ success: false, statusCode: 500, errorMessage: 'boom' }),
    );
  });

  it('drops dealer and entity ids that are not UUIDs', async () => {
    const { interceptor, auditService } = createHarness();
    const request = createRequest({
      params: { id: 'not-a-uuid' },
      body: { dealerId: 'also-not-a-uuid' },
    });

    await run(interceptor, createContext(request), () => of({ id: 'nope', dealerId: 'nope' }));
    await flush();

    expect(auditService.write).toHaveBeenCalledWith(
      expect.objectContaining({ dealerId: undefined, entityId: undefined }),
    );
  });
});
