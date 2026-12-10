import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AdminOnlyGuard } from '../../common/guards/admin-only.guard';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { CreateUserDto } from './dto/create-user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

@UseGuards(JwtAuthGuard, AdminOnlyGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  findAll(@Query() query: UserQueryDto) {
    return this.usersService.findAll(query);
  }

  @Post()
  create(@Req() req: { user: AuthUser }, @Body() dto: CreateUserDto) {
    return this.usersService.create(dto, req.user);
  }

  @Delete(':id')
  remove(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.remove(id, req.user);
  }

  @Patch(':id/verify')
  verify(@Param('id') id: string) {
    return this.usersService.verifyUser(id);
  }

  @Patch(':id/suspend')
  suspend(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.suspend(id, req.user);
  }

  @Patch(':id/reactivate')
  reactivate(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.reactivate(id, req.user);
  }

  @Patch(':id/archive')
  archive(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.archive(id, req.user);
  }

  @Patch(':id/revoke-sessions')
  revokeSessions(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.revokeSessions(id, req.user);
  }

  @Patch(':id/force-password-change')
  forcePasswordChange(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.usersService.forcePasswordChange(id, req.user);
  }

  @Patch(':id')
  update(@Req() req: { user: AuthUser }, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto, req.user);
  }
}
