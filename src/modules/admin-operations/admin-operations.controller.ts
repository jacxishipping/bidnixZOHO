import { Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AdminOnlyGuard } from '../../common/guards/admin-only.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { AdminOperationsService } from './admin-operations.service';
import { AdminAccountHealthQueryDto } from './dto/admin-account-health-query.dto';
import { AdminFailedJobsQueryDto } from './dto/admin-failed-jobs-query.dto';
import { AdminInfrastructureService } from './admin-infrastructure.service';
import { BrowserlessCapacityService } from '../auction-accounts/browserless-capacity.service';

@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@Controller('admin-operations')
export class AdminOperationsController {
  constructor(
    private readonly adminOperationsService: AdminOperationsService,
    private readonly adminInfrastructureService: AdminInfrastructureService,
    private readonly browserlessCapacityService: BrowserlessCapacityService,
  ) {}

  @Get('jobs/failed')
  listFailedJobs(@Query() query: AdminFailedJobsQueryDto) {
    return this.adminOperationsService.listFailedJobs(query);
  }

  @Post('jobs/sync/:jobId/retry')
  retrySyncJob(@Param('jobId') jobId: string) {
    return this.adminOperationsService.retrySyncJob(jobId);
  }

  @Get('auction-account-health')
  listAuctionAccountHealth(
    @Query() query: AdminAccountHealthQueryDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.adminOperationsService.listAuctionAccountHealth(query, req.user);
  }

  @Get('infrastructure')
  getInfrastructureOverview() {
    return this.adminInfrastructureService.getOverview();
  }

  @Get('browserless-pressure')
  getBrowserlessPressure() {
    return this.browserlessCapacityService.getPressureSnapshot();
  }

  @Get('security-posture')
  getSecurityPosture() {
    return this.adminOperationsService.getSecurityPosture();
  }
}
