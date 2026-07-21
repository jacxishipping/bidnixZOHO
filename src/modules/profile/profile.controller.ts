import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/interfaces/auth-user.interface';

import { UpdateProfileDto } from './dto/update-profile.dto';
import { CurrentProfileResponse, ProfileService } from './profile.service';

@UseGuards(JwtAuthGuard)
@Controller('profile')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  findCurrent(@Req() req: { user: AuthUser }): Promise<CurrentProfileResponse> {
    return this.profileService.getCurrentProfile(req.user);
  }

  @Patch()
  updateCurrent(
    @Req() req: { user: AuthUser },
    @Body() dto: UpdateProfileDto,
  ): Promise<CurrentProfileResponse> {
    return this.profileService.updateCurrentProfile(req.user, dto);
  }
}
