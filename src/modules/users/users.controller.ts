import { Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';

import { AdminOnlyGuard } from '../../common/guards/admin-only.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

import { UserQueryDto } from './dto/user-query.dto';
import { UsersService } from './users.service';

@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll(@Query() query: UserQueryDto) {
    return this.usersService.findAll(query);
  }

  @Patch(':id/verify')
  verify(@Param('id') id: string) {
    return this.usersService.verifyUser(id);
  }
}