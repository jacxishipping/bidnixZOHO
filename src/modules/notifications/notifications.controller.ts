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

import { AuthUser } from '../../common/interfaces/auth-user.interface';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';

import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { SavePushTokenDto } from './dto/save-push-token.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';
import { NotificationsService } from './notifications.service';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post('push-token')
  savePushToken(@Req() req: { user: AuthUser }, @Body() dto: SavePushTokenDto) {
    return this.notificationsService.savePushToken(req.user.id, dto);
  }

  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: NotificationsQueryDto) {
    return this.notificationsService.findAllForUser(req.user.id, query);
  }

  @Get('preferences')
  preferences(@Req() req: { user: AuthUser }) {
    return this.notificationsService.getPreferences(req.user.id);
  }

  @Patch('preferences')
  updatePreferences(
    @Req() req: { user: AuthUser },
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationsService.updatePreferences(req.user.id, dto);
  }

  @Patch(':id/read')
  markRead(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.notificationsService.markRead(req.user.id, id);
  }

  @Patch('read-all')
  markAllRead(@Req() req: { user: AuthUser }) {
    return this.notificationsService.markAllRead(req.user.id);
  }
}
