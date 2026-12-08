import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { UpdateCompanySettingDto } from './dto/company-setting.dto';
import { UpdateOrderCodeSettingsDto } from './dto/order-code-setting.dto';
import { SettingsService } from './settings.service';

type RequestWithUser = { user?: RequestUser };

@Controller('settings')
export class SettingsController {
  constructor(private readonly service: SettingsService) {}

  @Get('company')
  @RequirePermissions('system.config.manage')
  getCompany() { return this.service.getCompany(); }

  @Put('company')
  @RequirePermissions('system.config.manage')
  updateCompany(@Body() body: UpdateCompanySettingDto, @Req() request: RequestWithUser) { return this.service.updateCompany(body, request.user); }

  @Get('order-codes')
  @RequirePermissions('system.config.manage')
  getOrderCodes() { return this.service.getOrderCodes(); }

  @Put('order-codes')
  @RequirePermissions('system.config.manage')
  updateOrderCodes(@Body() body: UpdateOrderCodeSettingsDto, @Req() request: RequestWithUser) { return this.service.updateOrderCodes(body, request.user); }
}
