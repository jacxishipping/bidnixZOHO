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

import { BrokersService } from './brokers.service';
import { BrokerQueryDto } from './dto/broker-query.dto';
import { CreateBrokerDto } from './dto/create-broker.dto';
import { UpdateBrokerDto } from './dto/update-broker.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('brokers')
export class BrokersController {
  constructor(private readonly brokersService: BrokersService) {}

  @AccessControl(AccessResource.BROKER, 'write')
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateBrokerDto) {
    return this.brokersService.create(dto, req.user.id);
  }

  @AccessControl(AccessResource.BROKER, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: BrokerQueryDto) {
    return this.brokersService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.BROKER, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.brokersService.findOne(id, req.user);
  }

  @AccessControl(AccessResource.BROKER, 'write')
  @Patch(':id')
  update(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateBrokerDto,
  ) {
    return this.brokersService.update(id, dto, req.user.id);
  }

  @AccessControl(AccessResource.BROKER, 'write')
  @Delete(':id')
  async remove(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.brokersService.remove(id, req.user.id);

    return {
      message: 'Broker deleted successfully',
    };
  }
}
