import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../auth/permissions.decorator';
import { CommissionRulesService } from './commission-rules.service';
import { CommissionRuleActiveDto, CommissionRuleBodyDto, CommissionRuleQueryDto } from './dto/commission-rule.dto';

@ApiTags('commission-rules')
@Controller('commission-rules')
export class CommissionRulesController {
  constructor(private readonly service: CommissionRulesService) {}

  @Get()
  @RequirePermissions('commission.view')
  list(@Query() query: CommissionRuleQueryDto) { return this.service.list(query); }

  @Post()
  @RequirePermissions('commission.manage')
  create(@Body() dto: CommissionRuleBodyDto) { return this.service.create(dto); }

  @Put(':id')
  @RequirePermissions('commission.manage')
  update(@Param('id') id: string, @Body() dto: CommissionRuleBodyDto) { return this.service.update(id, dto); }

  @Patch(':id/active')
  @RequirePermissions('commission.manage')
  setActive(@Param('id') id: string, @Body() dto: CommissionRuleActiveDto) { return this.service.setActive(id, dto.isActive); }
}
