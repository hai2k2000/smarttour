import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import {
  ApproveVehicleScheduleDto,
  ListVehicleSchedulesQueryDto,
  ListVehiclesQueryDto,
  RejectVehicleScheduleDto,
  VehicleBodyDto,
  VehicleReportQueryDto,
  VehicleScheduleBodyDto,
} from './dto/vehicle.dto';
import { VehiclesService } from './vehicles.service';

type Request = { user?: RequestUser };

@ApiTags('vehicles')
@RequirePermissions('vehicle.view')
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly service: VehiclesService) {}

  @Get()
  list(@Query() query: ListVehiclesQueryDto) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions('vehicle.manage')
  create(@Body() dto: VehicleBodyDto) {
    return this.service.create(dto);
  }

  @Get('schedules')
  schedules(@Query() query: ListVehicleSchedulesQueryDto, @Req() request: Request) {
    return this.service.schedules(query, request.user);
  }

  @Post('schedules')
  @RequirePermissions('vehicle.request')
  createSchedule(@Body() dto: VehicleScheduleBodyDto, @Req() request: Request) {
    return this.service.createSchedule(dto, request.user);
  }

  @Get('report')
  report(@Query() query: VehicleReportQueryDto) {
    return this.service.report(query);
  }

  @Patch('schedules/:id')
  @RequirePermissions('vehicle.request')
  updateSchedule(@Param('id') id: string, @Body() dto: VehicleScheduleBodyDto, @Req() request: Request) {
    return this.service.updateSchedule(id, dto, request.user);
  }

  @Post('schedules/:id/approve')
  @RequirePermissions('vehicle.approve')
  approve(@Param('id') id: string, @Body() dto: ApproveVehicleScheduleDto, @Req() request: Request) {
    return this.service.approve(id, dto, request.user);
  }

  @Post('schedules/:id/reject')
  @RequirePermissions('vehicle.approve')
  reject(@Param('id') id: string, @Body() dto: RejectVehicleScheduleDto, @Req() request: Request) {
    return this.service.reject(id, dto, request.user);
  }

  @Post('schedules/:id/cancel')
  @RequirePermissions('vehicle.request')
  cancel(@Param('id') id: string, @Req() request: Request) {
    return this.service.cancel(id, request.user);
  }

  @Post('schedules/:id/complete')
  @RequirePermissions('vehicle.manage')
  complete(@Param('id') id: string, @Req() request: Request) {
    return this.service.complete(id, request.user);
  }

  @Patch(':id')
  @RequirePermissions('vehicle.manage')
  update(@Param('id') id: string, @Body() dto: VehicleBodyDto) {
    return this.service.update(id, dto);
  }
}
