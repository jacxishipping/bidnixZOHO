import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ActivityEventType, Prisma, User, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';

import { Role } from '../common/enums/role.enum';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { RedisCacheService } from '../common/redis/redis-cache.service';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import { ActivityService } from '../modules/activity/activity.service';
import { EmailOutboxService } from '../modules/notifications/email-outbox.service';
import { UsersService } from '../modules/users/users.service';

import { AuthResponseDto, AuthSessionDto, AuthUserDto } from './dto/auth-response.dto';
import { AuthStatusDto } from './dto/auth-status.dto';
import { LoginDto } from './dto/login.dto';
import { ACCESS_CODE_RATE_LIMITS, LoginRateLimitService } from './login-rate-limit.service';
import {
  RefreshTokenService,
  type RevokedSessionInfo,
  type SessionMetadata,
} from './refresh-token.service';
import { RegisterDto } from './dto/register.dto';
import { MfaService } from './mfa.service';
import {
  ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS,
  REVOKED_SESSION_TTL_SECONDS,
  getAccessTokenInvalidAfterKey,
  getRevokedSessionKey,
} from './session-invalidation';

const EMAIL_VERIFICATION_EXPIRY_HOURS = 24;
const PASSWORD_RESET_EXPIRY_HOURS = 2;
const LOGIN_FAILURE_BURST_WINDOW_HOURS = 24;
const LOGIN_FAILURE_BURST_LIMIT = 6;
const normalizeAccessCode = (value: string) => value.trim();

export type LoginFailureBurst = {
  identifier: string;
  method: 'email' | 'access_code' | 'unknown';
  attemptCount: number;
  lastAttemptAt: Date;
  recentIpAddresses: string[];
};

export type LoginFailureBurstSummary = {
  windowHours: number;
  totalFailedAttempts: number;
  bursts: LoginFailureBurst[];
};

@Injectable()
export class AuthService {
  constructor(
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly loginRateLimitService: LoginRateLimitService,
    private readonly refreshTokenService: RefreshTokenService,
    private readonly activityService: ActivityService,
    private readonly redisCache: RedisCacheService,
    private readonly emailOutbox: EmailOutboxService,
    private readonly configService: AppConfigService,
    private readonly mfaService: MfaService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthStatusDto> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(normalizedEmail);

    if (existing) {
      throw new BadRequestException('Email is already registered');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.usersService.createUser({
      name: dto.name,
      email: normalizedEmail,
      password: hashedPassword,
      role: Role.CUSTOMER,
      emailVerifiedAt: null,
    });

    await this.issueEmailVerificationForUser(user.id, true);

    return {
      message: 'Registration successful. Verify your email before signing in.',
      emailVerificationRequired: true,
    };
  }

  async login(dto: LoginDto, metadata: SessionMetadata = {}): Promise<AuthResponseDto> {
    const clientIp = metadata.clientIp ?? 'unknown';
    const hasAccessCode = Boolean(dto.brokerCode?.trim());
    const hasEmail = Boolean(dto.email?.trim());
    const hasPassword = Boolean(dto.password);

    if (hasAccessCode && (hasEmail || hasPassword)) {
      throw new BadRequestException('Use either email/password or access code');
    }

    if (hasAccessCode) {
      const accessCode = normalizeAccessCode(dto.brokerCode as string);
      const rateLimitKeys = this.getAccessCodeRateLimitKeys(clientIp, accessCode);

      await this.assertAccessCodeLoginAllowed(rateLimitKeys);

      const broker = await this.prisma.broker.findUnique({
        where: { brokerCode: accessCode },
        include: { user: true },
      });

      if (
        broker?.user &&
        !broker.deletedAt &&
        broker.user.role === Role.BROKER &&
        broker.user.status === UserStatus.active
      ) {
        await this.loginRateLimitService.resetMany(rateLimitKeys);
        await this.logLoginEvent(broker.user.id, broker.user.email, true, 'access_code', clientIp);
        return this.buildAuthResponse(broker.user, metadata);
      }

      const customer = await this.prisma.customer.findUnique({
        where: { customerCode: accessCode },
        include: { user: true },
      });

      if (
        !customer ||
        customer.deletedAt ||
        !customer.user ||
        customer.user.role !== Role.CUSTOMER ||
        customer.user.status !== UserStatus.active
      ) {
        await this.recordAccessCodeFailure(rateLimitKeys);
        await this.logLoginEvent(undefined, accessCode, false, 'access_code', clientIp);
        throw new UnauthorizedException('Invalid access code');
      }

      await this.loginRateLimitService.resetMany(rateLimitKeys);
      await this.logLoginEvent(
        customer.user.id,
        customer.user.email,
        true,
        'access_code',
        clientIp,
      );
      return this.buildAuthResponse(customer.user, metadata);
    }

    if (!hasEmail || !hasPassword) {
      throw new UnauthorizedException('Email and password are required');
    }

    const email = (dto.email as string).trim().toLowerCase();
    const password = dto.password as string;

    const user = await this.usersService.findByEmail(email);

    if (!user) {
      await this.logLoginEvent(undefined, email, false, 'email', clientIp);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.status !== UserStatus.active) {
      await this.logLoginEvent(user.id, email, false, 'email', clientIp);
      throw new ForbiddenException('This account is not active. Contact support for assistance.');
    }

    if (user.forcePasswordChangeAt) {
      throw new ForbiddenException(
        'Your administrator requires a password reset before you can sign in.',
      );
    }

    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
      await this.logLoginEvent(user.id, email, false, 'email', clientIp);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.emailVerifiedAt) {
      await this.logLoginEvent(user.id, email, false, 'email', clientIp);
      throw new ForbiddenException('Verify your email before signing in.');
    }

    if ((user.role as Role) === Role.BROKER) {
      throw new UnauthorizedException('Broker must login using 8-digit broker code');
    }

    if ((user.role === Role.ADMIN || user.role === Role.DEALER) && user.mfaSecret) {
      if (!dto.mfaCode || !(await this.mfaService.verifyUserCode(user.id, dto.mfaCode))) {
        await this.logLoginEvent(user.id, email, false, 'email', clientIp);
        throw new ForbiddenException('Enter a valid authenticator or recovery code to sign in.');
      }
    }

    await this.logLoginEvent(user.id, email, true, 'email', clientIp);
    return this.buildAuthResponse(user, metadata);
  }

  async meForContext(
    userContext: Pick<AuthUser, 'id' | 'impersonatedByUserId' | 'supportReason'>,
  ): Promise<AuthUserDto> {
    const user = await this.usersService.findById(userContext.id);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }
    if (user.status !== UserStatus.active) {
      throw new UnauthorizedException('This account is no longer active');
    }

    return this.toAuthUserDto(
      user,
      userContext.impersonatedByUserId ?? null,
      userContext.supportReason ?? null,
    );
  }

  async me(userOrId: AuthUser | string): Promise<AuthUserDto> {
    return this.meForContext(typeof userOrId === 'string' ? { id: userOrId } : userOrId);
  }

  async refresh(rawRefreshToken: string, metadata: SessionMetadata = {}): Promise<AuthResponseDto> {
    const result = await this.refreshTokenService.rotateToken(rawRefreshToken, metadata);

    if (!result) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.usersService.findById(result.userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    if (user.status !== UserStatus.active) {
      throw new UnauthorizedException('This account is no longer active');
    }

    if (user.forcePasswordChangeAt) {
      throw new ForbiddenException(
        'Your administrator requires a password reset before you can sign in.',
      );
    }

    const payload: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as Role,
      sessionId: result.session.id,
      impersonatedByUserId: result.session.impersonatedByUserId ?? null,
      supportReason: result.session.supportReason ?? null,
    };

    const accessToken = await this.jwtService.signAsync({
      sub: payload.id,
      email: payload.email,
      role: payload.role,
      sessionId: payload.sessionId,
      impersonatedByUserId: payload.impersonatedByUserId,
      supportReason: payload.supportReason,
    });

    return {
      accessToken,
      refreshToken: result.newToken,
      session: result.session,
      user: await this.toAuthUserDto(
        user,
        result.session.impersonatedByUserId ?? null,
        result.session.supportReason ?? null,
      ),
    };
  }

  async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    const revokedSession = await this.refreshTokenService.revokeToken(rawRefreshToken);

    if (revokedSession) {
      await this.redisCache.set(
        getRevokedSessionKey(revokedSession.id),
        '1',
        REVOKED_SESSION_TTL_SECONDS,
      );
      await this.logSessionRevocationEvent(revokedSession, 'current_session', 'Session signed out');
    }
  }

  async listSessions(userId: string): Promise<AuthSessionDto[]> {
    return this.refreshTokenService.listSessionsForUser(userId);
  }

  async listUserSessionsForAdmin(userId: string): Promise<AuthSessionDto[]> {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.refreshTokenService.listSessionsForUser(userId);
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const revokedSession = await this.refreshTokenService.revokeSessionForUser(userId, sessionId);
    await this.redisCache.set(
      getRevokedSessionKey(revokedSession.id),
      '1',
      REVOKED_SESSION_TTL_SECONDS,
    );
    await this.logSessionRevocationEvent(revokedSession, 'single_session', 'Session revoked');
  }

  async verifyLogoutCode(userId: string, code: string): Promise<boolean> {
    const customer = await this.prisma.customer.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!customer) return false;

    const now = new Date();
    const grants = await this.prisma.auctionAccountAccessGrant.findMany({
      where: {
        customerId: customer.id,
        requireLogoutCode: true,
        status: 'active',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      select: { logoutCodeHash: true },
    });

    for (const grant of grants) {
      if (grant.logoutCodeHash && (await bcrypt.compare(code, grant.logoutCodeHash))) {
        return true;
      }
    }

    return false;
  }

  async revokeUserSessionAsAdmin(userId: string, sessionId: string): Promise<void> {
    const revokedSession = await this.refreshTokenService.revokeSessionForUser(userId, sessionId);
    await this.redisCache.set(
      getRevokedSessionKey(revokedSession.id),
      '1',
      REVOKED_SESSION_TTL_SECONDS,
    );
    await this.logSessionRevocationEvent(revokedSession, 'single_session', 'Admin revoked session');
  }

  async revokeAllSessions(userId: string): Promise<number> {
    await this.markAccessTokensInvalid(userId);
    const revokedSessions = await this.refreshTokenService.revokeAllForUser(userId);
    await this.logBulkSessionRevocationEvent(
      userId,
      revokedSessions,
      'all_sessions',
      'All sessions revoked',
    );
    return revokedSessions.length;
  }

  async impersonate(
    actor: AuthUser,
    targetUserId: string,
    metadata: SessionMetadata = {},
  ): Promise<AuthResponseDto> {
    const targetUser = await this.usersService.findById(targetUserId);

    if (!targetUser) {
      throw new UnauthorizedException('User not found');
    }

    if ((targetUser.role as Role) === Role.ADMIN) {
      throw new ForbiddenException('Admin accounts cannot be impersonated');
    }

    const response = await this.buildAuthResponse(targetUser, {
      ...metadata,
      impersonatedByUserId: actor.id,
    });

    await this.activityService.record({
      actorUserId: actor.id,
      type: ActivityEventType.impersonation_started,
      title: `Support impersonation started for ${targetUser.name}`,
      body: `Admin support session opened for ${targetUser.email}.`,
      metadata: {
        impersonatedUserId: targetUser.id,
        impersonatedUserEmail: targetUser.email,
        impersonatedUserRole: targetUser.role,
        supportReason: metadata.supportReason ?? null,
      },
    });

    return response;
  }

  async stopImpersonation(
    actor: AuthUser,
    metadata: SessionMetadata = {},
  ): Promise<AuthResponseDto> {
    if (!actor.impersonatedByUserId) {
      throw new BadRequestException('No active impersonation session found');
    }

    const impersonator = await this.usersService.findById(actor.impersonatedByUserId);

    if (!impersonator || (impersonator.role as Role) !== Role.ADMIN) {
      throw new UnauthorizedException('Original admin session is unavailable');
    }

    const response = await this.buildAuthResponse(impersonator, metadata);

    await this.activityService.record({
      actorUserId: impersonator.id,
      type: ActivityEventType.impersonation_stopped,
      title: `Support impersonation ended for ${actor.email}`,
      body: `Returned to the admin session from ${actor.email}.`,
      metadata: {
        impersonatedUserId: actor.id,
        impersonatedUserEmail: actor.email,
        impersonatedUserRole: actor.role,
        supportReason: actor.supportReason ?? null,
      },
    });

    return response;
  }

  async verifyEmail(rawToken: string): Promise<AuthStatusDto> {
    const tokenHash = this.hashVerificationToken(rawToken);
    const token = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    if (!token || token.consumedAt || token.expiresAt <= new Date()) {
      throw new BadRequestException('The verification link is invalid or has expired.');
    }

    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({
        where: { tokenHash },
        data: { consumedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: token.userId },
        data: { emailVerifiedAt: new Date() },
      }),
      this.prisma.emailVerificationToken.updateMany({
        where: { userId: token.userId, consumedAt: null, tokenHash: { not: tokenHash } },
        data: { consumedAt: new Date() },
      }),
    ]);

    return { message: 'Email verified. You can sign in now.' };
  }

  async resendVerificationEmail(email: string): Promise<AuthStatusDto> {
    const user = await this.usersService.findByEmail(email.trim().toLowerCase());

    if (!user || user.emailVerifiedAt) {
      return {
        message:
          'If that account exists and still needs verification, a new verification email has been sent.',
      };
    }

    await this.issueEmailVerificationForUser(user.id, true);

    return {
      message:
        'If that account exists and still needs verification, a new verification email has been sent.',
    };
  }

  async requestPasswordReset(email: string): Promise<AuthStatusDto> {
    const normalizedEmail = email.trim().toLowerCase();
    const responseMessage = 'If that account exists, password reset instructions have been sent.';
    const user = await this.usersService.findByEmail(normalizedEmail);

    if (!user || (user.role as Role) === Role.BROKER) {
      return { message: responseMessage };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashVerificationToken(rawToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_HOURS * 60 * 60 * 1000);

    const resetUrl = `${this.configService.appBaseUrl.replace(/\/$/, '')}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.passwordResetToken.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await transaction.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
      await this.emailOutbox.enqueueInTransaction(transaction, {
        userId: user.id,
        to: user.email,
        subject: 'Reset your JX Bidding password',
        html: `<h2>Reset your password</h2><p>Hello ${user.name},</p><p>Use the link below to choose a new password for your account.</p><p><a href="${resetUrl}">Reset password</a></p><p>This link expires in ${PASSWORD_RESET_EXPIRY_HOURS} hours. If you did not request this, you can ignore this email.</p>`,
      });
    });

    return { message: responseMessage };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<AuthStatusDto> {
    const tokenHash = this.hashVerificationToken(rawToken);
    const token = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!token || token.consumedAt || token.expiresAt <= new Date()) {
      throw new BadRequestException('The password reset link is invalid or has expired.');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const revokedSessions = await this.prisma.refreshToken.findMany({
      where: { userId: token.userId, revokedAt: null },
      select: {
        id: true,
        userId: true,
        ipAddress: true,
        userAgent: true,
      },
    });

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { tokenHash },
        data: { consumedAt: new Date() },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: token.userId, consumedAt: null, tokenHash: { not: tokenHash } },
        data: { consumedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: token.userId },
        data: { password: hashedPassword, forcePasswordChangeAt: null },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.markAccessTokensInvalid(token.userId);
    await this.logBulkSessionRevocationEvent(
      token.userId,
      revokedSessions,
      'password_reset',
      'Sessions revoked after password reset',
    );

    return { message: 'Password updated. Sign in with your new password.' };
  }

  async listLoginFailureBursts(
    windowHours = LOGIN_FAILURE_BURST_WINDOW_HOURS,
    limit = LOGIN_FAILURE_BURST_LIMIT,
  ): Promise<LoginFailureBurstSummary> {
    const since = new Date(Date.now() - windowHours * 60 * 60 * 1000);
    const events = await this.prisma.activityEvent.findMany({
      where: {
        type: ActivityEventType.login_failed,
        createdAt: { gte: since },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
      select: {
        createdAt: true,
        metadata: true,
      },
    });

    const grouped = new Map<string, LoginFailureBurst>();

    for (const event of events) {
      const metadata = this.asJsonRecord(event.metadata);
      const identifier =
        typeof metadata?.identifier === 'string' && metadata.identifier.trim()
          ? metadata.identifier.trim()
          : 'Unknown';
      const method =
        metadata?.method === 'access_code' || metadata?.method === 'email'
          ? metadata.method
          : 'unknown';
      const ipAddress =
        typeof metadata?.clientIp === 'string' && metadata.clientIp.trim()
          ? metadata.clientIp.trim()
          : 'unknown';
      const key = `${method}:${identifier}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          identifier,
          method,
          attemptCount: 0,
          lastAttemptAt: event.createdAt,
          recentIpAddresses: [],
        });
      }

      const current = grouped.get(key)!;
      current.attemptCount += 1;

      if (event.createdAt > current.lastAttemptAt) {
        current.lastAttemptAt = event.createdAt;
      }

      if (ipAddress !== 'unknown' && !current.recentIpAddresses.includes(ipAddress)) {
        current.recentIpAddresses.push(ipAddress);
        current.recentIpAddresses = current.recentIpAddresses.slice(0, 3);
      }
    }

    const bursts = Array.from(grouped.values())
      .sort((left, right) => {
        if (right.attemptCount !== left.attemptCount) {
          return right.attemptCount - left.attemptCount;
        }

        return right.lastAttemptAt.getTime() - left.lastAttemptAt.getTime();
      })
      .slice(0, limit);

    return {
      windowHours,
      totalFailedAttempts: events.length,
      bursts,
    };
  }

  async issueEmailVerificationForUser(userId: string, force = false): Promise<void> {
    const user = await this.usersService.findById(userId);

    if (!user || (user.emailVerifiedAt && !force)) {
      return;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashVerificationToken(rawToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_HOURS * 60 * 60 * 1000);

    const verificationUrl = `${this.configService.appBaseUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawToken)}`;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.emailVerificationToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await transaction.emailVerificationToken.create({
        data: {
          userId,
          tokenHash,
          expiresAt,
        },
      });
      await this.emailOutbox.enqueueInTransaction(transaction, {
        userId,
        to: user.email,
        subject: 'Verify your JX Bidding email',
        html: `<h2>Verify your email</h2><p>Hello ${user.name},</p><p>Confirm your email address to secure your account.</p><p><a href="${verificationUrl}">Verify email</a></p><p>This link expires in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours.</p>`,
      });
    });

    await this.activityService.record({
      actorUserId: userId,
      type: ActivityEventType.email_verification_issued,
      title: 'Email verification issued',
      metadata: { delivery: 'outbox' },
    });
  }

  async startMfaSetup(user: AuthUser) {
    if (user.role !== Role.ADMIN && user.role !== Role.DEALER) {
      throw new ForbiddenException('MFA setup is available to administrators and dealer owners');
    }
    return this.mfaService.startSetup(user.id, user.email);
  }

  async confirmMfaSetup(user: AuthUser, code: string) {
    if (user.role !== Role.ADMIN && user.role !== Role.DEALER) {
      throw new ForbiddenException('MFA setup is available to administrators and dealer owners');
    }
    const result = await this.mfaService.confirmSetup(user.id, code);
    await this.activityService.record({
      actorUserId: user.id,
      type: ActivityEventType.mfa_enabled,
      title: 'Multi-factor authentication enabled',
    });
    return result;
  }

  async disableMfa(user: AuthUser, code: string, password: string) {
    if (user.role !== Role.ADMIN && user.role !== Role.DEALER) {
      throw new ForbiddenException('MFA setup is available to administrators and dealer owners');
    }
    const persistedUser = await this.usersService.findById(user.id);
    if (!persistedUser || !(await bcrypt.compare(password, persistedUser.password))) {
      throw new BadRequestException('Current password is incorrect');
    }
    await this.mfaService.disable(user.id, code);
    await this.activityService.record({
      actorUserId: user.id,
      type: ActivityEventType.mfa_disabled,
      title: 'Multi-factor authentication disabled',
    });
  }

  private async logLoginEvent(
    userId: string | undefined,
    identifier: string,
    success: boolean,
    method: 'email' | 'access_code',
    clientIp: string,
  ): Promise<void> {
    try {
      await this.activityService.record({
        actorUserId: userId,
        type: success ? ActivityEventType.login_success : ActivityEventType.login_failed,
        title: success ? `Login successful (${method})` : `Login failed (${method})`,
        metadata: { identifier, method, clientIp },
      });
    } catch {
      // Don't let audit logging failures break login
    }
  }

  private async logSessionRevocationEvent(
    session: RevokedSessionInfo,
    reason: 'all_sessions' | 'current_session' | 'password_reset' | 'single_session',
    title: string,
  ): Promise<void> {
    try {
      await this.activityService.record({
        actorUserId: session.userId,
        type: ActivityEventType.session_revoked,
        title,
        body: session.ipAddress
          ? `Session ${session.id.slice(0, 8)} from IP ${session.ipAddress} was revoked.`
          : `Session ${session.id.slice(0, 8)} was revoked.`,
        metadata: {
          reason,
          revokedCount: 1,
          sessionId: session.id,
          sessionIp: session.ipAddress,
          sessionUserAgent: session.userAgent,
        },
      });
    } catch {
      // Don't let audit logging failures break auth flows.
    }
  }

  private async logBulkSessionRevocationEvent(
    userId: string,
    sessions: RevokedSessionInfo[],
    reason: 'all_sessions' | 'password_reset',
    title: string,
  ): Promise<void> {
    try {
      await this.activityService.record({
        actorUserId: userId,
        type: ActivityEventType.session_revoked,
        title,
        body: `${sessions.length} active session${sessions.length === 1 ? '' : 's'} ${sessions.length === 1 ? 'was' : 'were'} revoked.`,
        metadata: {
          reason,
          revokedCount: sessions.length,
          sessionIds: sessions.map((session) => session.id),
          recentIps: Array.from(
            new Set(
              sessions
                .map((session) => session.ipAddress)
                .filter((value): value is string => Boolean(value)),
            ),
          ).slice(0, 5),
        },
      });
    } catch {
      // Don't let audit logging failures break auth flows.
    }
  }

  private async buildAuthResponse(
    user: User,
    metadata: SessionMetadata = {},
  ): Promise<AuthResponseDto> {
    const session = await this.refreshTokenService.createToken(user.id, metadata);
    const payload: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as Role,
      sessionId: session.session.id,
      impersonatedByUserId: session.session.impersonatedByUserId ?? null,
      supportReason: session.session.supportReason ?? null,
    };

    const accessToken = await this.jwtService.signAsync({
      sub: payload.id,
      email: payload.email,
      role: payload.role,
      sessionId: payload.sessionId,
      impersonatedByUserId: payload.impersonatedByUserId,
      supportReason: payload.supportReason,
    });

    return {
      accessToken,
      refreshToken: session.rawToken,
      session: session.session,
      user: await this.toAuthUserDto(
        user,
        session.session.impersonatedByUserId ?? null,
        session.session.supportReason ?? null,
      ),
    };
  }

  private async markAccessTokensInvalid(userId: string): Promise<void> {
    await this.redisCache.set(
      getAccessTokenInvalidAfterKey(userId),
      String(Date.now()),
      ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS,
    );
  }

  private async toAuthUserDto(
    user: User,
    impersonatedByUserId: string | null,
    supportReason: string | null,
  ): Promise<AuthUserDto> {
    const impersonatedBy = impersonatedByUserId
      ? await this.usersService.findById(impersonatedByUserId)
      : null;

    let requiresLogoutCode = false;
    if (user.role === Role.CUSTOMER) {
      const customer = await this.prisma.customer.findUnique({
        where: { userId: user.id },
        select: { id: true },
      });
      if (customer) {
        const now = new Date();
        const grant = await this.prisma.auctionAccountAccessGrant.findFirst({
          where: {
            customerId: customer.id,
            requireLogoutCode: true,
            status: 'active',
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            ],
          },
          select: { id: true },
        });
        requiresLogoutCode = Boolean(grant);
      }
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as Role,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
      impersonatedBy: impersonatedBy
        ? {
            id: impersonatedBy.id,
            name: impersonatedBy.name,
            email: impersonatedBy.email,
          }
        : null,
      supportReason,
      requiresLogoutCode,
    };
  }

  private hashVerificationToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private asJsonRecord(value: Prisma.JsonValue | null): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }

    return value as Record<string, unknown>;
  }

  private getAccessCodeRateLimitKeys(clientIp: string, accessCode: string): string[] {
    return [`access-code:ip:${clientIp}`, `access-code:value:${clientIp}:${accessCode}`];
  }

  private async assertAccessCodeLoginAllowed(keys: string[]): Promise<void> {
    await this.loginRateLimitService.assertAllowed(keys[0], ACCESS_CODE_RATE_LIMITS.perIp);
    await this.loginRateLimitService.assertAllowed(keys[1], ACCESS_CODE_RATE_LIMITS.perCodeAndIp);
  }

  private async recordAccessCodeFailure(keys: string[]): Promise<void> {
    await this.loginRateLimitService.recordFailure(keys[0], ACCESS_CODE_RATE_LIMITS.perIp);
    await this.loginRateLimitService.recordFailure(keys[1], ACCESS_CODE_RATE_LIMITS.perCodeAndIp);
  }
}
