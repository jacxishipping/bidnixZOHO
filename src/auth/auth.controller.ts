import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import { AdminOnlyGuard } from '../common/guards/admin-only.guard';
import { DealerOnlyGuard } from '../common/guards/dealer-only.guard';
import { AppConfigService } from '../config/app-config.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthUser } from '../common/interfaces/auth-user.interface';

import {
  REFRESH_TOKEN_COOKIE_NAME,
  clearAuthCookies,
  getCookieValue,
  setAuthCookies,
} from './auth-cookies';
import { AuthService } from './auth.service';
import { AuthResponseDto, AuthSessionDto, AuthUserDto } from './dto/auth-response.dto';
import { AuthStatusDto } from './dto/auth-status.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ImpersonateUserDto } from './dto/impersonate-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { MfaCodeDto } from './dto/mfa-code.dto';
import { DisableMfaDto } from './dto/disable-mfa.dto';

type AuthRequest = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

const LOGIN_THROTTLE =
  process.env.NODE_ENV === 'production'
    ? { short: { ttl: 60000, limit: 5 } }
    : { short: { ttl: 60000, limit: 30 } };

const resolveUserAgent = (request: AuthRequest) => {
  const userAgentHeader = request.headers?.['user-agent'];
  const userAgent = Array.isArray(userAgentHeader) ? userAgentHeader[0] : userAgentHeader;

  return userAgent?.trim() || null;
};

const resolveRefreshToken = (request: AuthRequest, dto?: RefreshTokenDto) =>
  dto?.refreshToken?.trim() || getCookieValue(request, REFRESH_TOKEN_COOKIE_NAME);

const resolveClientIp = (request: AuthRequest): string => {
  const forwardedForHeader = request.headers?.['x-forwarded-for'];
  const forwardedFor = Array.isArray(forwardedForHeader)
    ? forwardedForHeader[0]
    : forwardedForHeader;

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
  async login(
    @Body() dto: LoginDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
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
    return this.authService.me(req.user);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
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
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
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

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Get('admin/users/:id/sessions')
  adminSessions(@Param('id', new ParseUUIDPipe()) id: string): Promise<AuthSessionDto[]> {
    return this.authService.listUserSessionsForAdmin(id);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeSession(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.authService.revokeSession(req.user.id, id);
  }

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Delete('admin/users/:userId/sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeUserSessionAsAdmin(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.authService.revokeUserSessionAsAdmin(userId, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @Req() req: { user: AuthUser },
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    clearAuthCookies(res, this.configService.authCookieSecure);
    await this.authService.revokeAllSessions(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('verify-logout-code')
  async verifyLogoutCode(
    @Body() body: { code: string },
    @Req() req: { user: AuthUser },
  ): Promise<{ valid: boolean }> {
    const valid = await this.authService.verifyLogoutCode(req.user.id, body.code ?? '');
    return { valid };
  }

  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<AuthStatusDto> {
    return this.authService.verifyEmail(dto.token);
  }

  @UseGuards(JwtAuthGuard)
  @Post('mfa/setup')
  startMfaSetup(@Req() req: { user: AuthUser }) {
    return this.authService.startMfaSetup(req.user);
  }

  @UseGuards(JwtAuthGuard)
  @Post('mfa/confirm')
  confirmMfaSetup(@Req() req: { user: AuthUser }, @Body() dto: MfaCodeDto) {
    return this.authService.confirmMfaSetup(req.user, dto.code);
  }

  @UseGuards(JwtAuthGuard)
  @Post('mfa/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  disableMfa(@Req() req: { user: AuthUser }, @Body() dto: DisableMfaDto) {
    return this.authService.disableMfa(req.user, dto.code, dto.password);
  }

  @Post('resend-verification')
  resendVerification(@Body() dto: ResendVerificationDto): Promise<AuthStatusDto> {
    return this.authService.resendVerificationEmail(dto.email);
  }

  @Throttle({ short: { ttl: 60000, limit: 3 } })
  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto): Promise<AuthStatusDto> {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto): Promise<AuthStatusDto> {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Get('login-failure-bursts')
  loginFailureBursts() {
    return this.authService.listLoginFailureBursts();
  }

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Get('admin-only')
  adminOnly(@Req() req: { user: AuthUser }) {
    return { message: 'Admin access granted', userId: req.user.id };
  }

  @UseGuards(JwtAuthGuard, AdminOnlyGuard)
  @Post('impersonate/:id')
  async impersonate(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ImpersonateUserDto,
    @Req() req: { user: AuthUser } & AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const response = await this.authService.impersonate(req.user, id, {
      clientIp: resolveClientIp(req),
      userAgent: resolveUserAgent(req),
      supportReason: dto.reason,
    });

    setAuthCookies(res, response, this.configService.authCookieSecure);
    return response;
  }

  @UseGuards(JwtAuthGuard)
  @Post('stop-impersonation')
  async stopImpersonation(
    @Req() req: { user: AuthUser } & AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const response = await this.authService.stopImpersonation(req.user, {
      clientIp: resolveClientIp(req),
      userAgent: resolveUserAgent(req),
    });

    setAuthCookies(res, response, this.configService.authCookieSecure);
    return response;
  }

  @UseGuards(JwtAuthGuard, DealerOnlyGuard)
  @Get('dealer-only')
  dealerOnly(@Req() req: { user: AuthUser }) {
    return { message: 'Dealer access granted', userId: req.user.id };
  }
}
