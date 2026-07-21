import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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

import { CustomerPoliciesService } from './customer-policies.service';
import { CustomerPolicyQueryDto } from './dto/customer-policy-query.dto';
import { UpsertCustomerPolicyDto } from './dto/upsert-customer-policy.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('customer-policies')
export class CustomerPoliciesController {
  constructor(private readonly customerPoliciesService: CustomerPoliciesService) {}

  @AccessControl(AccessResource.CUSTOMER_POLICY, 'write')
  @Post()
  upsert(@Req() req: { user: AuthUser }, @Body() dto: UpsertCustomerPolicyDto) {
    return this.customerPoliciesService.upsert(dto, req.user.id);
  }

  @AccessControl(AccessResource.CUSTOMER_POLICY, 'read')
  @Get()
  findAll(@Query() query: CustomerPolicyQueryDto) {
    return this.customerPoliciesService.findAll(query);
  }

  @AccessControl(AccessResource.CUSTOMER_POLICY, 'read')
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.customerPoliciesService.findOne(id);
  }
}
