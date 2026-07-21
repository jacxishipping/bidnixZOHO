import {
  Body,
  Controller,
  Delete,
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

import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { PurchaseQueryDto } from './dto/purchase-query.dto';
import { PurchasesService } from './purchases.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @AccessControl(AccessResource.PURCHASE, 'write')
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreatePurchaseDto) {
    return this.purchasesService.create(dto, req.user);
  }

  @AccessControl(AccessResource.PURCHASE, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: PurchaseQueryDto) {
    return this.purchasesService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.PURCHASE, 'read')
  @Get('my')
  findMyPurchases(@Req() req: { user: AuthUser }, @Query() query: PurchaseQueryDto) {
    return this.purchasesService.findAllForUser(req.user.id, query);
  }

  @AccessControl(AccessResource.PURCHASE, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.purchasesService.findOne(id, req.user);
  }

  @AccessControl(AccessResource.PURCHASE, 'write')
  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.purchasesService.update(id);
  }

  @AccessControl(AccessResource.PURCHASE, 'write')
  @Delete(':id')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.purchasesService.remove(id);
  }
}
