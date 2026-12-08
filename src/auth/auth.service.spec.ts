import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { Role } from '../common/enums/role.enum';

import { AuthService } from './auth.service';

const PASSWORD = 'CorrectHorse1!';

async function hashPassword(password = PASSWORD): Promise<string> {
  return bcrypt.hash(password, 4);
}

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    name: 'Test User',
    email: 'user@example.com',
    role: Role.CUSTOMER,
    status: UserStatus.active,
    password: 'hashed-password',
    emailVerifiedAt: new Date('2025-01-01T00:00:00.000Z'),
    forcePasswordChangeAt: null,
    mfaSecret: null,
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createService() {
  const transaction = {
    emailVerificationToken: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
    passwordResetToken: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
  };

  const prisma = {
    broker: { findUnique: jest.fn() },
    customer: { findUnique: jest.fn().mockResolvedValue(null) },
    auctionAccountAccessGrant: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    emailVerificationToken: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
    passwordResetToken: {
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({}),
    },
    refreshToken: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    user: { update: jest.fn().mockResolvedValue({}) },
    activityEvent: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === 'function') {
        return (input as (tx: typeof transaction) => unknown)(transaction);
      }
      return Promise.all(input as Promise<unknown>[]);
    }),
  };

  const usersService = {
    findByEmail: jest.fn(),
    findById: jest.fn(),
    createUser: jest.fn(),
  };
  const jwtService = { signAsync: jest.fn().mockResolvedValue('access-token') };
  const loginRateLimitService = {
    assertAllowed: jest.fn().mockResolvedValue(undefined),
    recordFailure: jest.fn().mockResolvedValue(undefined),
    resetMany: jest.fn().mockResolvedValue(undefined),
  };
  const refreshTokenService = {
    createToken: jest.fn().mockResolvedValue({
      rawToken: 'refresh-token',
      session: { id: 'session-1', impersonatedByUserId: null, supportReason: null },
    }),
    rotateToken: jest.fn(),
    revokeToken: jest.fn(),
    revokeSessionForUser: jest.fn(),
    revokeAllForUser: jest.fn().mockResolvedValue([]),
    listSessionsForUser: jest.fn().mockResolvedValue([]),
  };
  const activityService = { record: jest.fn().mockResolvedValue(undefined) };
  const redisCache = { set: jest.fn().mockResolvedValue(undefined) };
  const emailOutbox = { enqueueInTransaction: jest.fn().mockResolvedValue(undefined) };
  const configService = { appBaseUrl: 'https://app.example.com' };
  const mfaService = { verifyUserCode: jest.fn().mockResolvedValue(true) };

  const service = new AuthService(
    usersService as never,
    jwtService as never,
    prisma as never,
    loginRateLimitService as never,
    refreshTokenService as never,
    activityService as never,
    redisCache as never,
    emailOutbox as never,
    configService as never,
    mfaService as never,
  );

  return {
    service,
    usersService,
    jwtService,
    prisma,
    loginRateLimitService,
    refreshTokenService,
    activityService,
    redisCache,
    emailOutbox,
    configService,
    mfaService,
    transaction,
  };
}

describe('AuthService', () => {
  describe('register', () => {
    it('rejects an email that is already registered', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(makeUser());

      await expect(
        service.register({ name: 'Test', email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(usersService.createUser).not.toHaveBeenCalled();
    });

    it('hashes the password and sends a verification email', async () => {
      const { service, usersService, prisma, emailOutbox, transaction } = createService();
      const createdUser = makeUser({ emailVerifiedAt: null });
      usersService.findByEmail.mockResolvedValue(null);
      usersService.createUser.mockResolvedValue(createdUser);
      usersService.findById.mockResolvedValue(createdUser);

      const result = await service.register({
        name: 'Test User',
        email: 'User@Example.com',
        password: PASSWORD,
      } as never);

      expect(usersService.createUser).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'user@example.com', role: Role.CUSTOMER }),
      );
      const created = usersService.createUser.mock.calls[0][0];
      await expect(bcrypt.compare(PASSWORD, created.password)).resolves.toBe(true);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(emailOutbox.enqueueInTransaction).toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({ to: 'user@example.com' }),
      );
      expect(result).toEqual({
        message: 'Registration successful. Verify your email before signing in.',
        emailVerificationRequired: true,
      });
    });
  });

  describe('login', () => {
    it('rejects mixing an access code with email credentials', async () => {
      const { service } = createService();

      await expect(
        service.login({
          brokerCode: '12345678',
          email: 'user@example.com',
          password: PASSWORD,
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('stops before any lookup when the access-code rate limit rejects', async () => {
      const { service, prisma, loginRateLimitService } = createService();
      loginRateLimitService.assertAllowed.mockRejectedValueOnce(
        new HttpException('Too many attempts', 429),
      );

      await expect(service.login({ brokerCode: '12345678' } as never)).rejects.toBeInstanceOf(
        HttpException,
      );
      expect(prisma.broker.findUnique).not.toHaveBeenCalled();
    });

    it('signs in a broker with a valid access code', async () => {
      const { service, prisma, loginRateLimitService, refreshTokenService } = createService();
      const brokerUser = makeUser({ id: 'broker-user', role: Role.BROKER });
      prisma.broker.findUnique.mockResolvedValue({
        id: 'broker-1',
        deletedAt: null,
        user: brokerUser,
      });

      const result = await service.login({ brokerCode: ' 12345678 ' } as never, {
        clientIp: '10.0.0.1',
      });

      expect(prisma.broker.findUnique).toHaveBeenCalledWith({
        where: { brokerCode: '12345678' },
        include: { user: true },
      });
      expect(loginRateLimitService.resetMany).toHaveBeenCalled();
      expect(refreshTokenService.createToken).toHaveBeenCalledWith('broker-user', {
        clientIp: '10.0.0.1',
      });
      expect(result).toEqual(
        expect.objectContaining({ accessToken: 'access-token', refreshToken: 'refresh-token' }),
      );
    });

    it('signs in a customer with a valid access code', async () => {
      const { service, prisma } = createService();
      const customerUser = makeUser({ id: 'customer-user' });
      prisma.broker.findUnique.mockResolvedValue(null);
      prisma.customer.findUnique.mockResolvedValue({
        id: 'customer-1',
        deletedAt: null,
        user: customerUser,
      });

      const result = await service.login({ brokerCode: '87654321' } as never);

      expect(result.user.id).toBe('customer-user');
      expect(result.user.requiresLogoutCode).toBe(false);
    });

    it('rejects an unknown access code and records the failure', async () => {
      const { service, prisma, loginRateLimitService } = createService();
      prisma.broker.findUnique.mockResolvedValue(null);
      prisma.customer.findUnique.mockResolvedValue(null);

      await expect(service.login({ brokerCode: '00000000' } as never)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(loginRateLimitService.recordFailure).toHaveBeenCalledTimes(2);
    });

    it('rejects an unknown email without revealing whether the account exists', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(null);

      await expect(
        service.login({ email: 'missing@example.com', password: PASSWORD } as never),
      ).rejects.toThrow('Invalid credentials');
    });

    it('rejects an inactive account', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({ status: UserStatus.suspended, password: await hashPassword() }),
      );

      await expect(
        service.login({ email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects an account that must change its password', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({ forcePasswordChangeAt: new Date(), password: await hashPassword() }),
      );

      await expect(
        service.login({ email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects a wrong password', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(makeUser({ password: await hashPassword() }));

      await expect(
        service.login({ email: 'user@example.com', password: 'wrong-password' } as never),
      ).rejects.toThrow('Invalid credentials');
    });

    it('rejects an unverified email', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({ emailVerifiedAt: null, password: await hashPassword() }),
      );

      await expect(
        service.login({ email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toThrow('Verify your email before signing in.');
    });

    it('rejects a broker signing in with email instead of an access code', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({ role: Role.BROKER, password: await hashPassword() }),
      );

      await expect(
        service.login({ email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toThrow('Broker must login using 8-digit broker code');
    });

    it('requires an MFA code for an admin with MFA enabled', async () => {
      const { service, usersService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({
          id: 'admin-1',
          role: Role.ADMIN,
          mfaSecret: 'secret',
          password: await hashPassword(),
        }),
      );

      await expect(
        service.login({ email: 'user@example.com', password: PASSWORD } as never),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('accepts a valid MFA code for an admin', async () => {
      const { service, usersService, mfaService, jwtService } = createService();
      usersService.findByEmail.mockResolvedValue(
        makeUser({
          id: 'admin-1',
          role: Role.ADMIN,
          mfaSecret: 'secret',
          password: await hashPassword(),
        }),
      );

      const result = await service.login({
        email: 'user@example.com',
        password: PASSWORD,
        mfaCode: '123456',
      } as never);

      expect(mfaService.verifyUserCode).toHaveBeenCalledWith('admin-1', '123456');
      expect(jwtService.signAsync).toHaveBeenCalled();
      expect(result.accessToken).toBe('access-token');
    });

    it('returns requiresLogoutCode when the customer has an active logout-code grant', async () => {
      const { service, usersService, prisma } = createService();
      usersService.findByEmail.mockResolvedValue(makeUser({ password: await hashPassword() }));
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1' });
      prisma.auctionAccountAccessGrant.findFirst.mockResolvedValue({ id: 'grant-1' });

      const result = await service.login({ email: 'user@example.com', password: PASSWORD } as never);

      expect(result.user.requiresLogoutCode).toBe(true);
    });
  });

  describe('refresh', () => {
    it('rejects an invalid refresh token', async () => {
      const { service, refreshTokenService } = createService();
      refreshTokenService.rotateToken.mockResolvedValue(null);

      await expect(service.refresh('bad-token')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a refresh token whose user no longer exists', async () => {
      const { service, refreshTokenService, usersService } = createService();
      refreshTokenService.rotateToken.mockResolvedValue({
        userId: 'user-1',
        newToken: 'new-refresh',
        session: { id: 'session-2', impersonatedByUserId: null, supportReason: null },
      });
      usersService.findById.mockResolvedValue(null);

      await expect(service.refresh('token')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a refresh for an inactive user', async () => {
      const { service, refreshTokenService, usersService } = createService();
      refreshTokenService.rotateToken.mockResolvedValue({
        userId: 'user-1',
        newToken: 'new-refresh',
        session: { id: 'session-2', impersonatedByUserId: null, supportReason: null },
      });
      usersService.findById.mockResolvedValue(makeUser({ status: UserStatus.suspended }));

      await expect(service.refresh('token')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects a refresh when a password change is required', async () => {
      const { service, refreshTokenService, usersService } = createService();
      refreshTokenService.rotateToken.mockResolvedValue({
        userId: 'user-1',
        newToken: 'new-refresh',
        session: { id: 'session-2', impersonatedByUserId: null, supportReason: null },
      });
      usersService.findById.mockResolvedValue(makeUser({ forcePasswordChangeAt: new Date() }));

      await expect(service.refresh('token')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rotates the refresh token and issues a new access token', async () => {
      const { service, refreshTokenService, usersService, jwtService } = createService();
      refreshTokenService.rotateToken.mockResolvedValue({
        userId: 'admin-1',
        newToken: 'new-refresh',
        session: { id: 'session-2', impersonatedByUserId: null, supportReason: null },
      });
      usersService.findById.mockResolvedValue(makeUser({ id: 'admin-1', role: Role.ADMIN }));

      const result = await service.refresh('refresh-token');

      expect(refreshTokenService.rotateToken).toHaveBeenCalledWith('refresh-token', {});
      expect(jwtService.signAsync).toHaveBeenCalled();
      expect(result).toEqual(
        expect.objectContaining({ accessToken: 'access-token', refreshToken: 'new-refresh' }),
      );
    });
  });

  describe('session revocation', () => {
    it('revokes all sessions and marks access tokens invalid', async () => {
      const { service, refreshTokenService, redisCache } = createService();
      refreshTokenService.revokeAllForUser.mockResolvedValue([
        { id: 'session-1', userId: 'user-1', ipAddress: '127.0.0.1', userAgent: 'jest' },
      ]);

      await expect(service.revokeAllSessions('user-1')).resolves.toBe(1);

      expect(refreshTokenService.revokeAllForUser).toHaveBeenCalledWith('user-1');
      expect(redisCache.set).toHaveBeenCalledWith(
        'auth:access-token-invalid-after:user-1',
        expect.any(String),
        35 * 24 * 60 * 60,
      );
    });

    it('marks only the revoked refresh session when signing out', async () => {
      const { service, refreshTokenService, redisCache } = createService();
      refreshTokenService.revokeToken.mockResolvedValue({
        id: 'session-1',
        userId: 'user-1',
        ipAddress: null,
        userAgent: null,
      });

      await service.revokeRefreshToken('refresh-token');

      expect(redisCache.set).toHaveBeenCalledWith(
        'auth:revoked-session:session-1',
        '1',
        2 * 24 * 60 * 60,
      );
    });

    it('does nothing when the refresh token is already invalid', async () => {
      const { service, refreshTokenService, redisCache } = createService();
      refreshTokenService.revokeToken.mockResolvedValue(null);

      await service.revokeRefreshToken('refresh-token');

      expect(redisCache.set).not.toHaveBeenCalled();
    });

    it('revokes a single session by id', async () => {
      const { service, refreshTokenService, redisCache } = createService();
      refreshTokenService.revokeSessionForUser.mockResolvedValue({
        id: 'session-1',
        userId: 'user-1',
        ipAddress: '10.0.0.1',
        userAgent: 'jest',
      });

      await service.revokeSession('user-1', 'session-1');

      expect(refreshTokenService.revokeSessionForUser).toHaveBeenCalledWith('user-1', 'session-1');
      expect(redisCache.set).toHaveBeenCalledWith(
        'auth:revoked-session:session-1',
        '1',
        2 * 24 * 60 * 60,
      );
    });
  });

  describe('verifyEmail', () => {
    it('rejects an unknown, consumed, or expired token', async () => {
      const { service, prisma } = createService();
      prisma.emailVerificationToken.findUnique.mockResolvedValue(null);

      await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(BadRequestException);

      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        consumedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(BadRequestException);

      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        consumedAt: null,
        expiresAt: new Date(Date.now() - 60_000),
      });
      await expect(service.verifyEmail('raw-token')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('marks the email verified and consumes outstanding tokens', async () => {
      const { service, prisma } = createService();
      prisma.emailVerificationToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.verifyEmail('raw-token')).resolves.toEqual({
        message: 'Email verified. You can sign in now.',
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { emailVerifiedAt: expect.any(Date) },
      });
      expect(prisma.emailVerificationToken.updateMany).toHaveBeenCalled();
    });
  });

  describe('requestPasswordReset', () => {
    it('returns the same message for unknown accounts and brokers', async () => {
      const { service, usersService, prisma } = createService();
      usersService.findByEmail.mockResolvedValueOnce(null);

      const unknown = await service.requestPasswordReset('missing@example.com');

      usersService.findByEmail.mockResolvedValueOnce(makeUser({ role: Role.BROKER }));
      const broker = await service.requestPasswordReset('broker@example.com');

      expect(unknown).toEqual({
        message: 'If that account exists, password reset instructions have been sent.',
      });
      expect(broker).toEqual(unknown);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates a reset token and queues the email', async () => {
      const { service, usersService, transaction, emailOutbox } = createService();
      usersService.findByEmail.mockResolvedValue(makeUser());

      const result = await service.requestPasswordReset(' USER@example.com ');

      expect(usersService.findByEmail).toHaveBeenCalledWith('user@example.com');
      expect(transaction.passwordResetToken.updateMany).toHaveBeenCalled();
      expect(transaction.passwordResetToken.create).toHaveBeenCalled();
      expect(emailOutbox.enqueueInTransaction).toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({
          to: 'user@example.com',
          html: expect.stringContaining('https://app.example.com/reset-password?token='),
        }),
      );
      expect(result.message).toBe(
        'If that account exists, password reset instructions have been sent.',
      );
    });
  });

  describe('resetPassword', () => {
    it('rejects an invalid reset token', async () => {
      const { service, prisma } = createService();
      prisma.passwordResetToken.findUnique.mockResolvedValue(null);

      await expect(service.resetPassword('raw-token', 'NewPassword1!')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('updates the password, revokes sessions, and invalidates access tokens', async () => {
      const { service, prisma, redisCache, activityService } = createService();
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        userId: 'user-1',
        consumedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      prisma.refreshToken.findMany.mockResolvedValue([
        { id: 'session-1', userId: 'user-1', ipAddress: '127.0.0.1', userAgent: 'jest' },
      ]);

      const result = await service.resetPassword('raw-token', 'NewPassword1!');

      const update = prisma.user.update.mock.calls[0][0];
      await expect(bcrypt.compare('NewPassword1!', update.data.password)).resolves.toBe(true);
      expect(update.data.forcePasswordChangeAt).toBeNull();
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(redisCache.set).toHaveBeenCalledWith(
        'auth:access-token-invalid-after:user-1',
        expect.any(String),
        35 * 24 * 60 * 60,
      );
      expect(activityService.record).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Sessions revoked after password reset' }),
      );
      expect(result.message).toBe('Password updated. Sign in with your new password.');
    });
  });

  describe('issueEmailVerificationForUser', () => {
    it('does nothing when the email is already verified', async () => {
      const { service, usersService, prisma } = createService();
      usersService.findById.mockResolvedValue(makeUser());

      await service.issueEmailVerificationForUser('user-1');

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates a new token when forced', async () => {
      const { service, usersService, transaction, emailOutbox } = createService();
      usersService.findById.mockResolvedValue(makeUser());

      await service.issueEmailVerificationForUser('user-1', true);

      expect(transaction.emailVerificationToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', consumedAt: null },
        data: { consumedAt: expect.any(Date) },
      });
      expect(emailOutbox.enqueueInTransaction).toHaveBeenCalledWith(
        transaction,
        expect.objectContaining({ to: 'user@example.com' }),
      );
    });
  });

  describe('me', () => {
    it('rejects a missing or inactive user', async () => {
      const { service, usersService } = createService();
      usersService.findById.mockResolvedValueOnce(null);

      await expect(service.me('user-1')).rejects.toBeInstanceOf(UnauthorizedException);

      usersService.findById.mockResolvedValueOnce(makeUser({ status: UserStatus.suspended }));

      await expect(service.me('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('returns the current user', async () => {
      const { service, usersService } = createService();
      usersService.findById.mockResolvedValue(makeUser({ id: 'admin-1', role: Role.ADMIN }));

      await expect(service.me('admin-1')).resolves.toEqual(
        expect.objectContaining({ id: 'admin-1', role: Role.ADMIN, requiresLogoutCode: false }),
      );
    });
  });

  describe('impersonation', () => {
    it('rejects impersonating an admin', async () => {
      const { service, usersService } = createService();
      usersService.findById.mockResolvedValue(makeUser({ role: Role.ADMIN }));

      await expect(
        service.impersonate({ id: 'admin-1', role: Role.ADMIN } as never, 'user-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('records the impersonation when starting', async () => {
      const { service, usersService, activityService } = createService();
      usersService.findById.mockResolvedValue(makeUser());

      const result = await service.impersonate(
        { id: 'admin-1', role: Role.ADMIN } as never,
        'user-1',
      );

      expect(result.accessToken).toBe('access-token');
      expect(activityService.record).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: 'admin-1' }),
      );
    });

    it('rejects stopping when there is no active impersonation', async () => {
      const { service } = createService();

      await expect(
        service.stopImpersonation({ id: 'user-1', impersonatedByUserId: null } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns to the admin session when stopping', async () => {
      const { service, usersService, activityService } = createService();
      usersService.findById.mockResolvedValue(makeUser({ id: 'admin-1', role: Role.ADMIN }));

      const result = await service.stopImpersonation({
        id: 'user-1',
        email: 'user@example.com',
        role: Role.CUSTOMER,
        impersonatedByUserId: 'admin-1',
        supportReason: 'help',
      } as never);

      expect(result.accessToken).toBe('access-token');
      expect(activityService.record).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: 'admin-1' }),
      );
    });
  });

  describe('verifyLogoutCode', () => {
    it('returns false when the user has no customer profile', async () => {
      const { service, prisma } = createService();
      prisma.customer.findUnique.mockResolvedValue(null);

      await expect(service.verifyLogoutCode('user-1', '123456')).resolves.toBe(false);
    });

    it('accepts a code matching an active grant', async () => {
      const { service, prisma } = createService();
      prisma.customer.findUnique.mockResolvedValue({ id: 'customer-1' });
      prisma.auctionAccountAccessGrant.findMany.mockResolvedValue([
        { logoutCodeHash: await bcrypt.hash('123456', 4) },
      ]);

      await expect(service.verifyLogoutCode('user-1', '123456')).resolves.toBe(true);
      await expect(service.verifyLogoutCode('user-1', '000000')).resolves.toBe(false);
    });
  });

  describe('listLoginFailureBursts', () => {
    it('groups failures by method and identifier', async () => {
      const { service, prisma } = createService();
      prisma.activityEvent.findMany.mockResolvedValue([
        {
          createdAt: new Date('2025-01-02T00:00:00.000Z'),
          metadata: { identifier: 'user@example.com', method: 'email', clientIp: '1.2.3.4' },
        },
        {
          createdAt: new Date('2025-01-01T00:00:00.000Z'),
          metadata: { identifier: 'user@example.com', method: 'email', clientIp: '1.2.3.5' },
        },
        {
          createdAt: new Date('2025-01-01T12:00:00.000Z'),
          metadata: { identifier: '12345678', method: 'access_code', clientIp: '1.2.3.4' },
        },
      ]);

      const result = await service.listLoginFailureBursts();

      expect(result.totalFailedAttempts).toBe(3);
      expect(result.bursts).toHaveLength(2);
      expect(result.bursts[0]).toEqual(
        expect.objectContaining({
          identifier: 'user@example.com',
          method: 'email',
          attemptCount: 2,
          recentIpAddresses: ['1.2.3.4', '1.2.3.5'],
        }),
      );
    });
  });
});
