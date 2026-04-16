import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { AdminOnlyGuard } from '../common/guards/admin-only.guard';
import { DealerOnlyGuard } from '../common/guards/dealer-only.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthUser } from '../common/interfaces/auth-user.interface';

import { AuthService } from './auth.service';
import { AuthResponseDto, AuthUserDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';

type AuthRequest = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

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
  constructor(private readonly authService: AuthService) {}

  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @Post('register')
  register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    return this.authService.register(dto);
  }

  @Throttle({ short: { ttl: 60000, limit: 5 } })
  @Post('login')
  login(@Body() dto: LoginDto, @Req() req: AuthRequest): Promise<AuthResponseDto> {
    return this.authService.login(dto, resolveClientIp(req));
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: { user: AuthUser }): Promise<AuthUserDto> {
    return this.authService.me(req.user.id);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(@Body() dto: RefreshTokenDto): Promise<AuthResponseDto> {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Body() dto: RefreshTokenDto): Promise<void> {
    return this.authService.revokeRefreshToken(dto.refreshToken);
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
