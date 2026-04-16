import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';

import { AccessResource } from '../../common/access/access-resource.enum';
import { AccessControl } from '../../common/decorators/access-control.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';

import { ActivityQueryDto } from './dto/activity-query.dto';
import { ActivityService } from './activity.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @AccessControl(AccessResource.ACTIVITY, 'read')
  @Get()
  findAll(@Query() query: ActivityQueryDto) {
    return this.activityService.findAll(query);
  }

  @AccessControl(AccessResource.ACTIVITY, 'read')
  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.activityService.findOne(id);
  }
}