import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { KpiCopyDto, KpiQueryDto, KpiTargetDto } from './dto/kpi.dto';
import { KpiService } from './kpi.service';

@ApiTags('kpi')
@Controller('kpi')
export class KpiController {
  constructor(private readonly service: KpiService) {}

  @Get('progress')
  @RequirePermissions('report.view')
  progress(@Query() query: KpiQueryDto, @Req() request?: { user?: RequestUser }) { return this.service.progress(query, request?.user); }

  @Put('targets')
  @RequirePermissions('kpi.manage')
  targets(@Body() dto: KpiTargetDto, @Req() request?: { user?: RequestUser }) { return this.service.upsertTarget(dto, request?.user); }

  @Delete('targets/:id')
  @RequirePermissions('kpi.manage')
  remove(@Param('id') id: string) { return this.service.removeTarget(id); }

  @Post('targets/copy')
  @RequirePermissions('kpi.manage')
  copy(@Body() dto: KpiCopyDto, @Req() request?: { user?: RequestUser }) { return this.service.copyTargets(dto, request?.user); }
}