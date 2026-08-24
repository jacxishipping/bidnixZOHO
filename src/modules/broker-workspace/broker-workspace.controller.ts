import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

import { BrokerWorkspaceService } from './broker-workspace.service';
import { CreateSavedSearchDto } from './dto/create-saved-search.dto';
import { ToggleWatchlistDto } from './dto/toggle-watchlist.dto';

@UseGuards(JwtAuthGuard)
@Controller('broker-workspace')
export class BrokerWorkspaceController {
  constructor(private readonly brokerWorkspaceService: BrokerWorkspaceService) {}

  @Get('watchlist')
  watchlist(@Req() req: { user: AuthUser }) {
    return this.brokerWorkspaceService.getWatchlist(req.user.id);
  }

  @Get('watchlist/dealer')
  dealerWatchlist(@Req() req: { user: AuthUser }) {
    return this.brokerWorkspaceService.getDealerWatchlist(req.user.id);
  }

  @Post('watchlist')
  addToWatchlist(@Req() req: { user: AuthUser }, @Body() dto: ToggleWatchlistDto) {
    return this.brokerWorkspaceService.addToWatchlist(req.user.id, dto);
  }

  @Delete('watchlist/:vehicleId')
  removeFromWatchlist(
    @Req() req: { user: AuthUser },
    @Param('vehicleId', new ParseUUIDPipe()) vehicleId: string,
  ) {
    return this.brokerWorkspaceService.removeFromWatchlist(req.user.id, vehicleId);
  }

  @Get('saved-searches')
  savedSearches(@Req() req: { user: AuthUser }) {
    return this.brokerWorkspaceService.getSavedSearches(req.user.id);
  }

  @Get('saved-searches/customer')
  customerSavedSearches(@Req() req: { user: AuthUser }) {
    return this.brokerWorkspaceService.getCustomerSavedSearchesForBroker(req.user.id);
  }

  @Post('saved-searches')
  createSavedSearch(@Req() req: { user: AuthUser }, @Body() dto: CreateSavedSearchDto) {
    return this.brokerWorkspaceService.createSavedSearch(req.user.id, dto);
  }

  @Patch('saved-searches/:id')
  updateSavedSearch(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateSavedSearchDto,
  ) {
    return this.brokerWorkspaceService.updateSavedSearch(req.user.id, id, dto);
  }

  @Delete('saved-searches/:id')
  deleteSavedSearch(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.brokerWorkspaceService.deleteSavedSearch(req.user.id, id);
  }
}
