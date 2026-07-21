import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { SaveLotWatchlistItemDto } from './dto/save-lot-watchlist-item.dto';
import { VehiclesService } from './vehicles.service';

@UseGuards(JwtAuthGuard)
@Controller('vehicles/watchlist')
export class LotWatchlistController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query('scope') scope?: string) {
    return this.vehiclesService.getLotWatchlist(req.user, scope);
  }

  @Post()
  save(@Req() req: { user: AuthUser }, @Body() dto: SaveLotWatchlistItemDto) {
    return this.vehiclesService.saveLotWatchlistItem(req.user, dto);
  }

  @Delete(':lotNumber')
  remove(
    @Req() req: { user: AuthUser },
    @Param('lotNumber') lotNumber: string,
    @Query('platform') platform?: string,
  ) {
    return this.vehiclesService.removeLotWatchlistItem(req.user, lotNumber, platform);
  }
}
