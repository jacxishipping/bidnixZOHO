import { Controller, Get, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';
import { VehiclesService } from '../vehicles/vehicles.service';

import { AiInsightsService } from './ai-insights.service';
import { calculateCopartLandedCost, type CopartPaymentMethod } from './copart-fee-calculator';
import { VinDecoderService } from './vin-decoder.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('ai')
export class AiInsightsController {
  constructor(
    private readonly aiInsightsService: AiInsightsService,
    private readonly vehiclesService: VehiclesService,
    private readonly vinDecoderService: VinDecoderService,
  ) {}

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('vin/:vin')
  decodeVin(@Param('vin') vin: string) {
    return this.vinDecoderService.decodeVin(vin);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('landed-cost')
  getLandedCost(
    @Query('bidAmount') bidAmount?: string,
    @Query('paymentMethod') paymentMethod?: CopartPaymentMethod,
    @Query('shippingEstimate') shippingEstimate?: string,
    @Query('brokerFee') brokerFee?: string,
    @Query('exportFee') exportFee?: string,
  ) {
    return calculateCopartLandedCost({
      bidAmount: Number.parseFloat(bidAmount ?? '0') || 0,
      paymentMethod,
      shippingEstimate: Number.parseFloat(shippingEstimate ?? '0') || 0,
      brokerFee: Number.parseFloat(brokerFee ?? '0') || 0,
      exportFee: Number.parseFloat(exportFee ?? '0') || 0,
    });
  }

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

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('authenticated-copart-search')
  async searchAuthenticatedCopartInventory(
    @Req() req: { user: AuthUser },
    @Query('query') query?: string,
    @Query('limit') limit?: string,
    @Query('accountId') accountId?: string,
  ) {
    const trimmedQuery = query?.trim() ?? '';
    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;
    const search = await this.vehiclesService.searchAuthenticatedCopartInventory(
      req.user,
      trimmedQuery,
      Number.isFinite(parsedLimit) ? parsedLimit : undefined,
      accountId,
    );

    return {
      ...search,
      source: 'authenticated-copart-session' as const,
      results: search.results.map((result) => ({
        ...result,
        aiReview: this.aiInsightsService.reviewSearchResult({
          lotNumber: result.lotNumber,
          location: result.location,
          titleCode: result.titleType,
          damage: result.damage,
          odometer: result.odometer,
          estimatedValue: result.estimatedRetailValue,
          description: result.saleInfo,
          imageUrls: result.imageUrl ? [result.imageUrl] : [],
        }),
      })),
    };
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('authenticated-copart-lot')
  async getAuthenticatedCopartLotDetail(
    @Req() req: { user: AuthUser },
    @Query('lotNumber') lotNumber?: string,
    @Query('accountId') accountId?: string,
  ) {
    const detail = await this.vehiclesService.getAuthenticatedCopartLotDetail(
      req.user,
      lotNumber?.trim() ?? '',
      accountId,
    );
    const reviewableDetail = {
      ...detail,
      lotNumber: detail.lotNumber,
      titleCode: detail.titleCode,
      estimatedValue: detail.estimatedValue,
    };

    return {
      ...detail,
      source: 'authenticated-copart-session' as const,
      aiReview: await this.aiInsightsService.reviewLot(reviewableDetail),
      scrapeAudit: this.aiInsightsService.auditScrape(reviewableDetail),
    };
  }
}
