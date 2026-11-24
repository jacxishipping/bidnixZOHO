import { UnauthorizedException } from '@nestjs/common';

import { Role } from '../../common/enums/role.enum';
import { AppConfigService } from '../../config/app-config.service';
import { UserStatus } from '@prisma/client';

import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  it('rejects access tokens issued before the invalidation cutoff', async () => {
    const redisCache = {
      get: jest.fn().mockResolvedValue(String(Date.now())),
    };

    const strategy = new JwtStrategy(
      { jwtSecret: 'x'.repeat(32) } as AppConfigService,
      redisCache as never,
      {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            status: UserStatus.active,
            role: Role.ADMIN,
            email: 'user@example.com',
          }),
        },
      } as never,
    );

    await expect(
      strategy.validate({
        sub: 'user-1',
        email: 'user@example.com',
        role: Role.ADMIN,
        iat: Math.floor((Date.now() - 60_000) / 1000),
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts access tokens issued after the invalidation cutoff', async () => {
    const cutoff = Date.now() - 60_000;
    const redisCache = {
      get: jest.fn().mockResolvedValue(String(cutoff)),
    };

    const strategy = new JwtStrategy(
      { jwtSecret: 'x'.repeat(32) } as AppConfigService,
      redisCache as never,
      {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            status: UserStatus.active,
            role: Role.ADMIN,
            email: 'user@example.com',
          }),
        },
      } as never,
    );

    await expect(
      strategy.validate({
        sub: 'user-1',
        email: 'user@example.com',
        role: Role.ADMIN,
        iat: Math.floor((Date.now() + 60_000) / 1000),
      }),
    ).resolves.toMatchObject({
      id: 'user-1',
      email: 'user@example.com',
      role: Role.ADMIN,
    });
  });

  it('rejects access tokens belonging to an individually revoked session', async () => {
    const redisCache = {
      get: jest
        .fn()
        .mockImplementation(async (key: string) =>
          key === 'auth:revoked-session:session-revoked-1' ? '1' : null,
        ),
    };

    const strategy = new JwtStrategy(
      { jwtSecret: 'x'.repeat(32) } as AppConfigService,
      redisCache as never,
      {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            status: UserStatus.active,
            role: Role.ADMIN,
            email: 'user@example.com',
          }),
        },
      } as never,
    );

    await expect(
      strategy.validate({
        sub: 'user-1',
        email: 'user@example.com',
        role: Role.ADMIN,
        sessionId: 'session-revoked-1',
        iat: Math.floor(Date.now() / 1000),
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
