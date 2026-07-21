import { forwardRef, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { AdminOnlyGuard } from '../common/guards/admin-only.guard';
import { AppConfigService } from '../config/app-config.service';
import { DealerOnlyGuard } from '../common/guards/dealer-only.guard';
import { ActivityModule } from '../modules/activity/activity.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { UsersModule } from '../modules/users/users.module';

import { AuthController } from './auth.controller';
import { LoginRateLimitService } from './login-rate-limit.service';
import { RefreshTokenService } from './refresh-token.service';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    forwardRef(() => UsersModule),
    ActivityModule,
    NotificationsModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [AppConfigService],
      useFactory: (configService: AppConfigService) => ({
        secret: configService.jwtSecret,
        signOptions: {
          expiresIn: configService.jwtExpiresIn,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    MfaService,
    LoginRateLimitService,
    RefreshTokenService,
    JwtStrategy,
    AdminOnlyGuard,
    DealerOnlyGuard,
  ],
  exports: [AuthService, RefreshTokenService],
})
export class AuthModule {}
