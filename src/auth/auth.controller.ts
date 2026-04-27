import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { AdminOnlyGuard } from '../common/guards/admin-only.guard';
import { DealerOnlyGuard } from '../common/guards/dealer-only.guard';
import { AppConfigService } from '../config/app-config.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthUser } from '../common/interfaces/auth-user.interface';

import { REFRESH_TOKEN_COOKIE_NAME, clearAuthCookies, getCookieValue, setAuthCookies } from './auth-cookies';
import { AuthService } from './auth.service';
import { AuthResponseDto, AuthSessionDto, AuthUserDto } from './dto/auth-response.dto';
import { AuthStatusDto } from './dto/auth-status.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';

type AuthRequest = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

const LOGIN_THROTTLE = process.env.NODE_ENV === 'production'
  ? { short: { ttl: 60000, limit: 5 } }
  : { short: { ttl: 60000, limit: 30 } };

const resolveUserAgent = (request: AuthRequest) => {
  const userAgentHeader = request.headers?.['user-agent'];
  const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] : userAgentHeader;

  return userAgent?.trim() || null;
};

const resolveRefreshToken = (request: AuthRequest, dto?: RefreshTokenDto) => dto?.refreshToken?.trim() || getCookieValue(request, REFRESH_TOKEN_COOKIE_NAME);

const resolveClientIp = (request: AuthRequest): string => {
  const forwardedForHeader = request.headers?.['x-forwarded-for'];
  const forwardedFor = Array.isArray(forwardedForHeader) ? forwardedForHeader[0] : forwardedForHeader;

  if (forwardedFor) {
    return forwardedFor.split(',')[0]?.trim() || 'unknown';
  }

  return request.ip?.trim() || 'unknown';
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: AppConfigService,
  ) {}

  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @Post('register')
  register(@Body() dto: RegisterDto): Promise<AuthStatusDto> {
    return this.authService.register(dto);
  }

  @Throttle(LOGIN_THROTTLE)
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: AuthRequest, @Res({ passthrough: true }) res: Response): Promise<AuthResponseDto> {
    const response = await this.authService.login(dto, {
      clientIp: resolveClientIp(req),
      userAgent: resolveUserAgent(req),
    });

    setAuthCookies(res, response, this.configService.authCookieSecure);
    return response;
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: { user: AuthUser }): Promise<AuthUserDto> {
    return this.authService.me(req.user.id);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto, @Req() req: AuthRequest, @Res({ passthrough: true }) res: Response): Promise<AuthResponseDto> {
    const refreshToken = resolveRefreshToken(req, dto);

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const response = await this.authService.refresh(refreshToken, {
      clientIp: resolveClientIp(req),
      userAgent: resolveUserAgent(req),
    });

    setAuthCookies(res, response, this.configService.authCookieSecure);
    return response;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: RefreshTokenDto, @Req() req: AuthRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    const refreshToken = resolveRefreshToken(req, dto);

    clearAuthCookies(res, this.configService.authCookieSecure);

    if (!refreshToken) {
      return;
    }

    await this.authService.revokeRefreshToken(refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('sessions')
  sessions(@Req() req: { user: AuthUser }): Promise<AuthSessionDto[]> {
    return this.authService.listSessions(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeSession(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    return this.authService.revokeSession(req.user.id, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@Req() req: { user: AuthUser }, @Res({ passthrough: true }) res: Response): Promise<void> {
    clearAuthCookies(res, this.configService.authCookieSecure);
    await this.authService.revokeAllSessions(req.user.id);
  }

  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<AuthStatusDto> {
    return this.authService.verifyEmail(dto.token);
  }

  @Post('resend-verification')
  resendVerification(@Body() dto: ResendVerificationDto): Promise<AuthStatusDto> {
    return this.authService.resendVerificationEmail(dto.email);
  }

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Get('admin-only')
  adminOnly(@Req() req: { user: AuthUser }) {
    return { message: 'Admin access granted', userId: req.user.id };
  }

  @UseGuards(JwtAuthGuard, DealerOnlyGuard)
  @Get('dealer-only')
  dealerOnly(@Req() req: { user: AuthUser }) {
    return { message: 'Dealer access granted', userId: req.user.id };
  }
}
