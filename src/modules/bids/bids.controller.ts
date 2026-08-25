import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { BidsService } from './bids.service';
import { ApproveBidDto } from './dto/approve-bid.dto';
import { BidQueryDto } from './dto/bid-query.dto';
import { CreateBidDto } from './dto/create-bid.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('bids')
export class BidsController {
  constructor(private readonly bidsService: BidsService) {}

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
  findOne(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: { user: AuthUser }) {
    return this.bidsService.findOne(id, req.user);
  }

  @AccessControl(AccessResource.BID, 'write')
  @Post()
  create(@Body() dto: CreateBidDto, @Req() req: { user: AuthUser }) {
    return this.bidsService.create(dto, req.user);
  }

  @AccessControl(AccessResource.BID, 'write')
  @Patch(':id/approval')
  approveCustomerBid(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ApproveBidDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.bidsService.approveCustomerRequest(id, dto, req.user);
  }
}
