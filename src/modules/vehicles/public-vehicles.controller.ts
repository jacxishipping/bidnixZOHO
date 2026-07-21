import { BadRequestException, Controller, Get, Query } from '@nestjs/common';

import { VehiclesService } from './vehicles.service';

@Controller('public/vehicles')
export class PublicVehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Get('copart-search')
  searchCopartInventory(@Query('query') query?: string, @Query('limit') limit?: string) {
    const trimmedQuery = query?.trim() ?? '';

    if (!trimmedQuery) {
      throw new BadRequestException('Search query is required');
    }

    const parsedLimit = limit ? Number.parseInt(limit, 10) : undefined;

    return this.vehiclesService.searchPublicCopartInventory(
      trimmedQuery,
      Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    );
  }

  @Get('copart-lot')
  getCopartLotDetail(@Query('lotNumber') lotNumber?: string) {
    const trimmedLotNumber = lotNumber?.trim() ?? '';

    if (!trimmedLotNumber) {
      throw new BadRequestException('Lot number is required');
    }

    return this.vehiclesService.getPublicCopartLotDetail(trimmedLotNumber);
  }
}
