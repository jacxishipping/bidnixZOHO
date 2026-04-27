import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ActivityEventType, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';

import { Role } from '../common/enums/role.enum';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { RedisCacheService } from '../common/redis/redis-cache.service';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../database/prisma.service';
import { ActivityService } from '../modules/activity/activity.service';
import { EmailService } from '../modules/notifications/email.service';
import { UsersService } from '../modules/users/users.service';

import { AuthResponseDto, AuthSessionDto, AuthUserDto } from './dto/auth-response.dto';
import { AuthStatusDto } from './dto/auth-status.dto';
import { LoginDto } from './dto/login.dto';
import { ACCESS_CODE_RATE_LIMITS, LoginRateLimitService } from './login-rate-limit.service';
import { RefreshTokenService, type SessionMetadata } from './refresh-token.service';
import { RegisterDto } from './dto/register.dto';
import { ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS, getAccessTokenInvalidAfterKey } from './session-invalidation';

const EMAIL_VERIFICATION_EXPIRY_HOURS = 24;
const normalizeAccessCode = (value: string) => value.trim();

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly loginRateLimitService: LoginRateLimitService,
    private readonly refreshTokenService: RefreshTokenService,
    private readonly activityService: ActivityService,
    private readonly redisCache: RedisCacheService,
    private readonly emailService: EmailService,
    private readonly configService: AppConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<AuthStatusDto> {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersService.findByEmail(normalizedEmail);

    if (existing) {
      throw new BadRequestException('Email is already registered');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.usersService.createUser({
      ...dto,
      email: normalizedEmail,
      password: hashedPassword,
      role: dto.role ?? Role.CUSTOMER,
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

      if (broker?.user && broker.user.role === Role.BROKER) {
        await this.loginRateLimitService.resetMany(rateLimitKeys);
        await this.logLoginEvent(broker.user.id, broker.user.email, true, 'access_code', clientIp);
        return this.buildAuthResponse(broker.user, metadata);
      }

      const customer = await this.prisma.customer.findUnique({
        where: { customerCode: accessCode },
        include: { user: true },
      });

      if (!customer || !customer.user || customer.user.role !== Role.CUSTOMER) {
        await this.recordAccessCodeFailure(rateLimitKeys);
        await this.logLoginEvent(undefined, accessCode, false, 'access_code', clientIp);
        throw new UnauthorizedException('Invalid access code');
      }

      await this.loginRateLimitService.resetMany(rateLimitKeys);
      await this.logLoginEvent(customer.user.id, customer.user.email, true, 'access_code', clientIp);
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

    await this.logLoginEvent(user.id, email, true, 'email', clientIp);
    return this.buildAuthResponse(user, metadata);
  }

  async me(userId: string): Promise<AuthUserDto> {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.toAuthUserDto(user);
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

    const payload: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as Role,
    };

    const accessToken = await this.jwtService.signAsync({
      sub: payload.id,
      email: payload.email,
      role: payload.role,
    });

    return {
      accessToken,
      refreshToken: result.newToken,
      session: result.session,
      user: this.toAuthUserDto(user),
    };
  }

  async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    await this.refreshTokenService.revokeToken(rawRefreshToken);
  }

  async listSessions(userId: string): Promise<AuthSessionDto[]> {
    return this.refreshTokenService.listSessionsForUser(userId);
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.refreshTokenService.revokeSessionForUser(userId, sessionId);
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.markAccessTokensInvalid(userId);
    await this.refreshTokenService.revokeAllForUser(userId);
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
      return { message: 'If that account exists and still needs verification, a new verification email has been sent.' };
    }

    await this.issueEmailVerificationForUser(user.id, true);

    return { message: 'If that account exists and still needs verification, a new verification email has been sent.' };
  }

  async issueEmailVerificationForUser(userId: string, force = false): Promise<void> {
    const user = await this.usersService.findById(userId);

    if (!user || (user.emailVerifiedAt && !force)) {
      return;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashVerificationToken(rawToken);
    const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_EXPIRY_HOURS * 60 * 60 * 1000);

    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.emailVerificationToken.create({
        data: {
          userId,
          tokenHash,
          expiresAt,
        },
      }),
    ]);

    const verificationUrl = `${this.configService.appBaseUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawToken)}`;

    await this.emailService.send(
      user.email,
      'Verify your JX Bidding email',
      `<h2>Verify your email</h2><p>Hello ${user.name},</p><p>Confirm your email address to secure your account.</p><p><a href="${verificationUrl}">Verify email</a></p><p>This link expires in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours.</p>`,
    );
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

  private async buildAuthResponse(user: User, metadata: SessionMetadata = {}): Promise<AuthResponseDto> {
    const payload: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as Role,
    };

    const accessToken = await this.jwtService.signAsync({
      sub: payload.id,
      email: payload.email,
      role: payload.role,
    });

    const session = await this.refreshTokenService.createToken(user.id, metadata);

    return {
      accessToken,
      refreshToken: session.rawToken,
      session: session.session,
      user: this.toAuthUserDto(user),
    };
  }

  private async markAccessTokensInvalid(userId: string): Promise<void> {
    await this.redisCache.set(
      getAccessTokenInvalidAfterKey(userId),
      String(Date.now()),
      ACCESS_TOKEN_INVALID_AFTER_TTL_SECONDS,
    );
  }

  private toAuthUserDto(user: User): AuthUserDto {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as Role,
      emailVerifiedAt: user.emailVerifiedAt,
      createdAt: user.createdAt,
    };
  }

  private hashVerificationToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private getAccessCodeRateLimitKeys(clientIp: string, accessCode: string): string[] {
    return [
      `access-code:ip:${clientIp}`,
      `access-code:value:${clientIp}:${accessCode}`,
    ];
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
