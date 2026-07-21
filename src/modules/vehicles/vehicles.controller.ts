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
import type { AuthUser } from '../../common/interfaces/auth-user.interface';

import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { ImportCopartLotDto } from './dto/import-copart-lot.dto';
import { UpdateVehicleDto } from './dto/update-vehicle.dto';
import { VehicleQueryDto } from './dto/vehicle-query.dto';
import { VehiclesService } from './vehicles.service';

@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @AccessControl(AccessResource.VEHICLE, 'write')
  @Post()
  create(@Body() dto: CreateVehicleDto) {
    return this.vehiclesService.create(dto);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get()
  findAll(@Req() req: { user: AuthUser }, @Query() query: VehicleQueryDto) {
    return this.vehiclesService.findAll(query, req.user);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get('my')
  findMyVehicles(@Req() req: { user: AuthUser }, @Query() query: VehicleQueryDto) {
    return this.vehiclesService.findAllForUser(req.user.id, query);
  }

  @AccessControl(AccessResource.VEHICLE, 'write')
  @Post('import/copart-lot')
  importCopartLot(@Req() req: { user: AuthUser }, @Body() dto: ImportCopartLotDto) {
    return this.vehiclesService.importCopartLot(dto, req.user);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get(':id')
  findOne(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.vehiclesService.findOneDetailed(id, req.user);
  }

  @AccessControl(AccessResource.VEHICLE, 'read')
  @Get(':id/gallery')
  findGallery(@Req() req: { user: AuthUser }, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.vehiclesService.findGallery(id, req.user);
  }

  @AccessControl(AccessResource.VEHICLE, 'write')
  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateVehicleDto) {
    return this.vehiclesService.update(id, dto);
  }

  @AccessControl(AccessResource.VEHICLE, 'write')
  @Delete(':id')
  async remove(@Param('id', new ParseUUIDPipe()) id: string) {
    await this.vehiclesService.remove(id);

    return {
      message: 'Vehicle deleted successfully',
    };
  }
}
