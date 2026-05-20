import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { Idempotent } from '../../common/idempotency/idempotent.decorator';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { BidsService } from './bids.service';
import { CreateBidDto } from './dto/create-bid.dto';
import { BidQueryDto } from './dto/bid-query.dto';
import { UpdateBidStatusDto } from './dto/update-bid-status.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('bids')
export class BidsController {
  constructor(private readonly bidsService: BidsService) {}

  @AccessControl(AccessResource.BID, 'write')
  @Idempotent()
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateBidDto) {
    return this.bidsService.create(dto, req.user);
  }

  @AccessControl(AccessResource.BID, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: BidQueryDto) {
    return this.bidsService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.BID, 'read')
  @Get('my')
  findMyBids(@Req() req: { user: AuthUser }, @Query() query: BidQueryDto) {
    return this.bidsService.findAllForUser(req.user.id, query);
  }

  @AccessControl(AccessResource.BID, 'read')
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.bidsService.findOne(id);
  }

  @AccessControl(AccessResource.BID, 'write')
  @Idempotent()
  @Patch(':id/status')
  updateStatus(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateBidStatusDto) {
    return this.bidsService.updateStatus(id, dto);
  }
}
