import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { RedisCacheService } from '../../common/redis/redis-cache.service';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { UserStatus } from '@prisma/client';
import { Role } from '../../common/enums/role.enum';
import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { ACCESS_TOKEN_COOKIE_NAME, getCookieValue } from '../auth-cookies';
import { getAccessTokenInvalidAfterKey, getRevokedSessionKey } from '../session-invalidation';

interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  sessionId?: string;
  impersonatedByUserId?: string | null;
  supportReason?: string | null;
  iat?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: AppConfigService,
    private readonly redisCache: RedisCacheService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (request) =>
          getCookieValue(
            request as { headers?: Record<string, string | string[] | undefined> },
            ACCESS_TOKEN_COOKIE_NAME,
          ),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.jwtSecret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { status: true, role: true, email: true },
    });
    if (!user || user.status !== UserStatus.active) {
      throw new UnauthorizedException('This account is not active');
    }
    if (payload.sessionId) {
      const revokedSession = await this.redisCache.get(getRevokedSessionKey(payload.sessionId));
      if (revokedSession) {
        throw new UnauthorizedException('Session has been revoked');
      }
    }

    const invalidAfterValue = await this.redisCache.get(getAccessTokenInvalidAfterKey(payload.sub));

    if (invalidAfterValue) {
      const invalidAfter = Number(invalidAfterValue);
      const issuedAt = payload.iat ? payload.iat * 1000 : 0;

      if (!issuedAt || issuedAt < invalidAfter) {
        throw new UnauthorizedException('Session has expired');
      }
    }

    return {
      id: payload.sub,
      email: user.email,
      role: user.role as Role,
      sessionId: payload.sessionId,
      impersonatedByUserId: payload.impersonatedByUserId ?? null,
      supportReason: payload.supportReason ?? null,
    };
  }
}
