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

import { DealersService } from './dealers.service';
import { CreateDealerDto } from './dto/create-dealer.dto';
import { DealerQueryDto } from './dto/dealer-query.dto';
import { UpdateDealerDto } from './dto/update-dealer.dto';
import { UpdateDealerTeamMemberDto } from './dto/update-dealer-team-member.dto';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('dealers')
export class DealersController {
  constructor(private readonly dealersService: DealersService) {}

  @AccessControl(AccessResource.DEALER, 'write')
  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateDealerDto) {
    return this.dealersService.create(dto, req.user.id);
  }

  @AccessControl(AccessResource.DEALER, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: DealerQueryDto) {
    return this.dealersService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.DEALER, 'read')
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.dealersService.findOne(id);
  }

  @AccessControl(AccessResource.DEALER, 'read')
  @Get(':id/users')
  findTeamMembers(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.dealersService.findTeamMembers(id, req.user);
  }

  @AccessControl(AccessResource.DEALER, 'write')
  @Patch(':id')
  update(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateDealerDto,
  ) {
    return this.dealersService.update(id, dto, req.user);
  }

  @AccessControl(AccessResource.DEALER, 'write')
  @Patch(':id/users/:userId')
  updateTeamMember(
    @Req() req: { user: AuthUser },
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: UpdateDealerTeamMemberDto,
  ) {
    return this.dealersService.updateTeamMember(id, userId, dto, req.user);
  }

  @AccessControl(AccessResource.DEALER, 'write')
  @Delete(':id')
  async remove(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.dealersService.remove(id, req.user.id);

    return {
      message: 'Dealer deleted successfully',
    };
  }
}
