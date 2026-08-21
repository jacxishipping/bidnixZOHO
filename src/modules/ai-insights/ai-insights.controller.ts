import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';
import { VehiclesService } from '../vehicles/vehicles.service';

import { AiInsightsService } from './ai-insights.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('ai')
export class AiInsightsController {
  constructor(
    private readonly aiInsightsService: AiInsightsService,
    private readonly vehiclesService: VehiclesService,
  ) {}

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('lot-reviews/:vehicleId')
  async reviewLot(
    @Req() req: { user: AuthUser },
    @Param('vehicleId', new ParseUUIDPipe()) vehicleId: string,
  ) {
    const vehicle = await this.vehiclesService.findOneDetailed(vehicleId, req.user);
    return this.aiInsightsService.reviewLot(vehicle);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('scrape-audits/:vehicleId')
  async auditScrape(
    @Req() req: { user: AuthUser },
    @Param('vehicleId', new ParseUUIDPipe()) vehicleId: string,
  ) {
    const vehicle = await this.vehiclesService.findOneDetailed(vehicleId, req.user);
    return this.aiInsightsService.auditScrape(vehicle);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('pre-bid-checklists/:vehicleId')
  async getPreBidChecklist(
    @Req() req: { user: AuthUser },
    @Param('vehicleId', new ParseUUIDPipe()) vehicleId: string,
  ) {
    const vehicle = await this.vehiclesService.findOneDetailed(vehicleId, req.user);
    return this.aiInsightsService.createPreBidChecklist(vehicle);
  }
}
