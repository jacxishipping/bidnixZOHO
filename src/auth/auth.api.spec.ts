import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserStatus, type User } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { Role } from '../common/enums/role.enum';
import { RedisCacheService } from '../common/redis/redis-cache.service';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import { ActivityService } from '../modules/activity/activity.service';
import { EmailService } from '../modules/notifications/email.service';
import { EmailOutboxService } from '../modules/notifications/email-outbox.service';
import { UsersService } from '../modules/users/users.service';
import { createHttpTestApp } from '../test-utils/http-test-app';

import { REFRESH_TOKEN_COOKIE_NAME } from './auth-cookies';
import { AuthController } from './auth.controller';
import { AdminOnlyGuard } from '../common/guards/admin-only.guard';
import { DealerOnlyGuard } from '../common/guards/dealer-only.guard';
import { AuthService } from './auth.service';
import { LoginRateLimitService } from './login-rate-limit.service';
import { MfaService } from './mfa.service';
import { RefreshTokenService } from './refresh-token.service';

type Mocked<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => infer R ? jest.Mock<R, A> : T[K];
};

const createUser = async (overrides: Partial<User> = {}): Promise<User> => ({
  id: 'user-1',
  name: 'Dealer User',
  email: 'dealer@example.com',
  password: await bcrypt.hash('Password123!', 4),
  role: Role.DEALER,
  status: UserStatus.active,
  emailVerifiedAt: new Date('2024-01-01T00:00:00.000Z'),
  forcePasswordChangeAt: null,
  mfaSecret: null,
  mfaPendingSecret: null,
  mfaEnabledAt: null,
  mfaRecoveryCodeHashes: [],
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
  ...overrides,
});

const createSession = (
  overrides: Partial<{
    id: string;
    createdAt: Date;
    expiresAt: Date;
    revokedAt: Date | null;
    lastUsedAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
  }> = {},
) => ({
  id: 'session-1',
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  expiresAt: new Date('2024-02-01T00:00:00.000Z'),
  revokedAt: null,
  lastUsedAt: new Date('2024-01-01T00:00:00.000Z'),
  ipAddress: '198.51.100.10',
  userAgent: 'jest',
  ...overrides,
});

describe('Auth API', () => {
  let app: INestApplication;
  let baseUrl: string;
  let usersService: Mocked<Pick<UsersService, 'findByEmail' | 'findById'>>;
  let jwtService: Mocked<Pick<JwtService, 'signAsync'>>;
  let prisma: {
    broker: { findUnique: jest.Mock };
    customer: { findUnique: jest.Mock };
  };
  let loginRateLimitService: Mocked<
    Pick<LoginRateLimitService, 'assertAllowed' | 'recordFailure' | 'resetMany'>
  >;
  let refreshTokenService: Mocked<Pick<RefreshTokenService, 'createToken' | 'rotateToken'>>;
  let activityService: Mocked<Pick<ActivityService, 'record'>>;

  beforeEach(async () => {
    usersService = {
      findByEmail: jest.fn(),
      findById: jest.fn(),
    };

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed-access-token'),
    };

    prisma = {
      broker: { findUnique: jest.fn() },
      customer: { findUnique: jest.fn() },
    };

    loginRateLimitService = {
      assertAllowed: jest.fn().mockResolvedValue(undefined),
      recordFailure: jest.fn().mockResolvedValue(undefined),
      resetMany: jest.fn().mockResolvedValue(undefined),
    };

    refreshTokenService = {
      createToken: jest.fn().mockResolvedValue({
        rawToken: 'refresh-token-1',
        session: createSession(),
      }),
      rotateToken: jest.fn().mockResolvedValue({
        userId: 'user-1',
        newToken: 'refresh-token-2',
        session: createSession({ id: 'session-2' }),
      }),
    };

    activityService = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const testApp = await createHttpTestApp({
      controllers: [AuthController],
      providers: [
        AuthService,
        AdminOnlyGuard,
        DealerOnlyGuard,
        { provide: UsersService, useValue: usersService },
        { provide: JwtService, useValue: jwtService },
        { provide: PrismaService, useValue: prisma },
        { provide: LoginRateLimitService, useValue: loginRateLimitService },
        { provide: RefreshTokenService, useValue: refreshTokenService },
        { provide: ActivityService, useValue: activityService },
        { provide: EmailService, useValue: { send: jest.fn().mockResolvedValue(undefined) } },
        { provide: EmailOutboxService, useValue: { enqueueInTransaction: jest.fn() } },
        { provide: MfaService, useValue: { verifyUserCode: jest.fn().mockResolvedValue(true) } },
        {
          provide: AppConfigService,
          useValue: { authCookieSecure: false, appBaseUrl: 'http://localhost:3000' },
        },
        { provide: RedisCacheService, useValue: { set: jest.fn().mockResolvedValue(undefined) } },
      ],
    });

    app = testApp.app;
    baseUrl = testApp.baseUrl;
    // Match production behind one proxy hop so X-Forwarded-For is honored.
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  });

  afterEach(async () => {
    await app.close();
  });

  it('logs in with email/password, normalizes the email, and sets auth cookies', async () => {
    const user = await createUser();
    usersService.findByEmail.mockResolvedValue(user);

    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.10',
        'user-agent': 'jest-auth-client',
      },
      body: JSON.stringify({ email: 'DEALER@EXAMPLE.COM', password: 'Password123!' }),
    });

    expect(response.status).toBe(201);
    expect(usersService.findByEmail).toHaveBeenCalledWith('dealer@example.com');
    expect(activityService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user-1',
        title: 'Login successful (email)',
      }),
    );

    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('jxbidding_access_token=signed-access-token');
    expect(setCookie).toContain('jxbidding_refresh_token=refresh-token-1');

    const body = await response.json();
    expect(body.user).toEqual(
      expect.objectContaining({
        id: 'user-1',
        role: Role.DEALER,
        email: 'dealer@example.com',
      }),
    );
    expect(body.session.id).toBe('session-1');
  });

  it('logs in brokers through the access-code branch', async () => {
    const brokerUser = await createUser({
      id: 'broker-user-1',
      role: Role.BROKER,
      email: 'broker@example.com',
      name: 'Broker User',
    });
    prisma.broker.findUnique.mockResolvedValue({ user: brokerUser });

    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.44' },
      body: JSON.stringify({ brokerCode: '12345678' }),
    });

    expect(response.status).toBe(201);
    expect(prisma.broker.findUnique).toHaveBeenCalledWith({
      where: { brokerCode: '12345678' },
      include: { user: true },
    });
    expect(loginRateLimitService.assertAllowed).toHaveBeenCalledTimes(2);
    expect(loginRateLimitService.resetMany).toHaveBeenCalledWith([
      'access-code:ip:203.0.113.44',
      'access-code:value:203.0.113.44:12345678',
    ]);

    const body = await response.json();
    expect(body.user).toEqual(
      expect.objectContaining({
        id: 'broker-user-1',
        role: Role.BROKER,
      }),
    );
  });

  it('refreshes auth from the refresh-token cookie and rotates the session', async () => {
    const user = await createUser();
    usersService.findById.mockResolvedValue(user);

    const response = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        cookie: `${REFRESH_TOKEN_COOKIE_NAME}=refresh-token-1`,
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.11',
        'user-agent': 'jest-refresh-client',
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(200);
    expect(refreshTokenService.rotateToken).toHaveBeenCalledWith('refresh-token-1', {
      clientIp: '198.51.100.11',
      userAgent: 'jest-refresh-client',
    });

    const setCookie = response.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('jxbidding_access_token=signed-access-token');
    expect(setCookie).toContain('jxbidding_refresh_token=refresh-token-2');

    const body = await response.json();
    expect(body.session.id).toBe('session-2');
  });

  it('enforces dealer-only access and rejects brokers for the guarded endpoint', async () => {
    const dealerResponse = await fetch(`${baseUrl}/api/auth/dealer-only`, {
      headers: {
        'x-test-role': Role.DEALER,
        'x-test-user-id': 'dealer-1',
      },
    });

    expect(dealerResponse.status).toBe(200);
    expect(await dealerResponse.json()).toEqual({
      message: 'Dealer access granted',
      userId: 'dealer-1',
    });

    const brokerResponse = await fetch(`${baseUrl}/api/auth/dealer-only`, {
      headers: {
        'x-test-role': Role.BROKER,
        'x-test-user-id': 'broker-1',
      },
    });

    expect(brokerResponse.status).toBe(403);
    expect(await brokerResponse.json()).toEqual(
      expect.objectContaining({
        message: 'Dealer access only',
        statusCode: 403,
      }),
    );
  });
});
