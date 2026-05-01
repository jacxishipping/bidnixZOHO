import { Controller, Get, Req, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { AnalyticsService } from './analytics.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @AccessControl(AccessResource.ANALYTICS, 'read')
  @Get('dashboard')
  dashboard(@Req() req: { user: AuthUser }) {
    return this.analyticsService.getDashboard(req.user);
  }

  @AccessControl(AccessResource.ANALYTICS, 'read')
  @Get('broker-overview')
  brokerOverview(@Req() req: { user: AuthUser }) {
    return this.analyticsService.getBrokerGrantOverview(req.user);
  }
}
