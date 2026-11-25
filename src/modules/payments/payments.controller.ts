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

import { CreatePaymentDto } from './dto/create-payment.dto';
import { PaymentQueryDto } from './dto/payment-query.dto';
import { UpdatePaymentStatusDto } from './dto/update-payment-status.dto';
import { PaymentsService } from './payments.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @AccessControl(AccessResource.PAYMENT, 'write')
  @Post()
  create(@Body() dto: CreatePaymentDto) {
    return this.paymentsService.create(dto);
  }

  @AccessControl(AccessResource.PAYMENT, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: PaymentQueryDto) {
    return this.paymentsService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.PAYMENT, 'read')
  @Get('my')
  findMine(@Req() req: { user: AuthUser }, @Query() query: PaymentQueryDto) {
    return this.paymentsService.findAllForUser(req.user.id, query);
  }

  @AccessControl(AccessResource.PAYMENT, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.paymentsService.findOne(id, req.user);
  }

  @AccessControl(AccessResource.PAYMENT, 'write')
  @Patch(':id/status')
  updateStatus(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdatePaymentStatusDto,
  ) {
    return this.paymentsService.updateStatus(id, dto, req.user);
  }
}
