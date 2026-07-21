import { HttpException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service';

import { ACCESS_CODE_RATE_LIMITS, LoginRateLimitService } from './login-rate-limit.service';

describe('LoginRateLimitService', () => {
  let records: Map<string, { count: number; resetAt: Date }>;
  let prisma: {
    loginRateLimit: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
      update: jest.Mock;
      deleteMany: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let service: LoginRateLimitService;

  beforeEach(() => {
    records = new Map();

    prisma = {
      loginRateLimit: {
        findUnique: jest.fn(async ({ where: { key } }) => records.get(key) ?? null),
        upsert: jest.fn(async ({ where: { key }, update, create }) => {
          const existing = records.get(key);
          records.set(
            key,
            existing
              ? { count: update.count, resetAt: update.resetAt }
              : { count: create.count, resetAt: create.resetAt },
          );
        }),
        update: jest.fn(async ({ where: { key }, data }) => {
          const existing = records.get(key);
          if (!existing) {
            throw new Error('Missing record');
          }

          records.set(key, {
            count: existing.count + (data.count?.increment ?? 0),
            resetAt: existing.resetAt,
          });
        }),
        deleteMany: jest.fn(
          async ({
            where: {
              key: { in: keys },
            },
          }) => {
            for (const key of keys) {
              records.delete(key);
            }
          },
        ),
        delete: jest.fn(async ({ where: { key } }) => {
          records.delete(key);
        }),
      },
      $transaction: jest.fn(async (callback) => callback(prisma)),
    };

    service = new LoginRateLimitService(prisma as unknown as PrismaService);
  });

  it('increments failures inside the active window', async () => {
    await service.recordFailure('access-code:ip:test', ACCESS_CODE_RATE_LIMITS.perIp);
    await service.recordFailure('access-code:ip:test', ACCESS_CODE_RATE_LIMITS.perIp);

    expect(records.get('access-code:ip:test')?.count).toBe(2);
  });

  it('blocks requests once the limit is reached', async () => {
    records.set('access-code:value:test', {
      count: ACCESS_CODE_RATE_LIMITS.perCodeAndIp.limit,
      resetAt: new Date(Date.now() + 60_000),
    });

    await expect(
      service.assertAllowed('access-code:value:test', ACCESS_CODE_RATE_LIMITS.perCodeAndIp),
    ).rejects.toThrow(HttpException);
  });

  it('resets keys by deleting stored buckets', async () => {
    records.set('access-code:ip:test', {
      count: 3,
      resetAt: new Date(Date.now() + 60_000),
    });
    records.set('access-code:value:test', {
      count: 2,
      resetAt: new Date(Date.now() + 60_000),
    });

    await service.resetMany(['access-code:ip:test', 'access-code:value:test']);

    expect(records.size).toBe(0);
  });
});
