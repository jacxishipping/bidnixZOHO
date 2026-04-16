import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditService } from './audit/audit.service';

import { RbacGuard } from './guards/rbac.guard';

@Global()
@Module({
  providers: [
    RbacGuard,
    AuditService,
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
  exports: [RbacGuard, AuditService],
})
export class CommonModule {}
