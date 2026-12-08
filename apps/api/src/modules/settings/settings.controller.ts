import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { UpdateCompanySettingDto } from './dto/company-setting.dto';
import { UpdateFinanceCatalogDto, UpdateOrderCodeSettingsDto, UpdateOrderTermTemplatesDto } from './dto/order-code-setting.dto';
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

  @Get('order-terms')
  @RequirePermissions('system.config.manage')
  getOrderTermTemplates() { return this.service.getOrderTermTemplates(); }

  @Put('order-terms')
  @RequirePermissions('system.config.manage')
  updateOrderTermTemplates(@Body() body: UpdateOrderTermTemplatesDto, @Req() request: RequestWithUser) { return this.service.updateOrderTermTemplates(body, request.user); }

  /** Used by the order form to prefill terms on a new order. */
  @Get('order-terms/:type')
  @RequirePermissions('order.view')
  orderTermTemplatesFor(@Param('type') type: string) { return this.service.orderTermTemplatesFor(type); }

  /** Names and on/off for finance types and methods; every signed-in user reads it (finance forms, order panels). */
  @Get('finance-catalog')
  getFinanceCatalog() { return this.service.getFinanceCatalog(); }

  @Put('finance-catalog')
  @RequirePermissions('system.config.manage')
  updateFinanceCatalog(@Body() body: UpdateFinanceCatalogDto, @Req() request: RequestWithUser) { return this.service.updateFinanceCatalog(body, request.user); }
}
