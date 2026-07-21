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
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { CustomersService } from './customers.service';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @AccessControl(AccessResource.CUSTOMER, 'write')
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateCustomerDto) {
    return this.customersService.create(dto, req.user.id);
  }

  @AccessControl(AccessResource.CUSTOMER, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: CustomerQueryDto) {
    return this.customersService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.CUSTOMER, 'read')
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.customersService.findOne(id);
  }

  @AccessControl(AccessResource.CUSTOMER, 'write')
  @Patch(':id')
  update(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.customersService.update(id, dto, req.user.id);
  }

  @AccessControl(AccessResource.CUSTOMER, 'write')
  @Delete(':id')
  async remove(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.customersService.remove(id, req.user.id);

    return {
      message: 'Customer deleted successfully',
    };
  }
}
