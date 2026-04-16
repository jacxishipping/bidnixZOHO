import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ActivityEventType, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';

import { Role } from '../common/enums/role.enum';
import { AuthUser } from '../common/interfaces/auth-user.interface';
import { PrismaService } from '../database/prisma.service';
import { ActivityService } from '../modules/activity/activity.service';
import { UsersService } from '../modules/users/users.service';

import { AuthResponseDto, AuthUserDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { ACCESS_CODE_RATE_LIMITS, LoginRateLimitService } from './login-rate-limit.service';
import { RefreshTokenService } from './refresh-token.service';
import { RegisterDto } from './dto/register.dto';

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
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const existing = await this.usersService.findByEmail(dto.email);

    if (existing) {
      throw new BadRequestException('Email is already registered');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.usersService.createUser({
      ...dto,
      password: hashedPassword,
      role: dto.role ?? Role.CUSTOMER,
    });

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto, clientIp = 'unknown'): Promise<AuthResponseDto> {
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
        return this.buildAuthResponse(broker.user);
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
      return this.buildAuthResponse(customer.user);
    }

    if (!hasEmail || !hasPassword) {
      throw new UnauthorizedException('Email and password are required');
    }

    const email = dto.email as string;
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

    if ((user.role as Role) === Role.BROKER) {
      throw new UnauthorizedException('Broker must login using 8-digit broker code');
    }

    await this.logLoginEvent(user.id, email, true, 'email', clientIp);
    return this.buildAuthResponse(user);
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

  async me(userId: string): Promise<AuthUserDto> {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return this.toAuthUserDto(user);
  }

  async refresh(rawRefreshToken: string): Promise<AuthResponseDto> {
    const result = await this.refreshTokenService.rotateToken(rawRefreshToken);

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
      user: this.toAuthUserDto(user),
    };
  }

  async revokeRefreshToken(rawRefreshToken: string): Promise<void> {
    await this.refreshTokenService.revokeToken(rawRefreshToken);
  }

  private async buildAuthResponse(user: User): Promise<AuthResponseDto> {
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

    const refreshToken = await this.refreshTokenService.createToken(user.id);

    return {
      accessToken,
      refreshToken,
      user: this.toAuthUserDto(user),
    };
  }

  private toAuthUserDto(user: User): AuthUserDto {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as Role,
      createdAt: user.createdAt,
    };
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
