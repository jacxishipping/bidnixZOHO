import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { InvoiceQueryDto } from './dto/invoice-query.dto';
import { InvoicesService } from './invoices.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @AccessControl(AccessResource.INVOICE, 'write')
  @Post()
  create(@Body() dto: CreateInvoiceDto) {
    return this.invoicesService.create(dto);
  }

  @AccessControl(AccessResource.INVOICE, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: InvoiceQueryDto) {
    return this.invoicesService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.INVOICE, 'read')
  @Get('my')
  findMine(@Req() req: { user: AuthUser }, @Query() query: InvoiceQueryDto) {
    return this.invoicesService.findAllForUser(req.user.id, query);
  }

  @AccessControl(AccessResource.INVOICE, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.invoicesService.findOne(id, req.user);
  }
}