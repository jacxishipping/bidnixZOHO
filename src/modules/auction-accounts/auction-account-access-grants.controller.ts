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

import { AuctionAccountAccessGrantsService } from './auction-account-access-grants.service';
import { AuctionAccountAccessGrantQueryDto } from './dto/auction-account-access-grant-query.dto';
import { CreateAuctionAccountAccessGrantDto } from './dto/create-auction-account-access-grant.dto';
import { UpdateAuctionAccountAccessGrantDto } from './dto/update-auction-account-access-grant.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('auction-account-access-grants')
export class AuctionAccountAccessGrantsController {
  constructor(private readonly accessGrantsService: AuctionAccountAccessGrantsService) {}

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateAuctionAccountAccessGrantDto) {
    return this.accessGrantsService.create(dto, req.user.id);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: AuctionAccountAccessGrantQueryDto) {
    return this.accessGrantsService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'read')
  @Get('matrix')
  matrix(@Req() req: { user: AuthUser }) {
    return this.accessGrantsService.assignmentMatrix(req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.accessGrantsService.findOne(id, req.user);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Patch(':id')
  update(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAuctionAccountAccessGrantDto,
  ) {
    return this.accessGrantsService.update(id, dto, req.user.id);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Post(':id/revoke')
  revoke(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.accessGrantsService.revoke(id, req.user.id);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Post(':id/suspend')
  suspend(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.accessGrantsService.suspend(id, req.user.id);
  }

  @AccessControl(AccessResource.AUCTION_ACCOUNT_ACCESS_GRANT, 'write')
  @Post(':id/reinstate')
  reinstate(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.accessGrantsService.reinstate(id, req.user.id);
  }
}
