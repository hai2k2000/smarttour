import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ServerResponse } from 'node:http';
import { RequirePermissions } from '../auth/permissions.decorator';
import { RequestUser } from '../auth/data-scope';
import { CreatePaymentReminderDto, PaymentRemindersQueryDto, UpdatePaymentReminderDto } from './dto/payment-reminders.dto';
import { PaymentRemindersService } from './payment-reminders.service';

type RequestWithUser = { user?: RequestUser };

@Controller('payment-reminders')
@RequirePermissions('finance.debt.view')
export class PaymentRemindersController {
  constructor(private readonly service: PaymentRemindersService) {}
  @Get() list(@Query() query: PaymentRemindersQueryDto, @Req() request: RequestWithUser) { return this.service.list(query, request.user); }
  @Get('export') @RequirePermissions('finance.debt.view', 'order.export')
  async export(@Query() query: PaymentRemindersQueryDto, @Req() request: RequestWithUser, @Res({ passthrough: true }) response: ServerResponse) { response.setHeader('Content-Type', 'text/csv; charset=utf-8'); response.setHeader('Content-Disposition', 'attachment; filename="smarttour-payment-reminders.csv"'); return this.service.exportCsv(query, request.user); }
  @Post() @RequirePermissions('finance.debt.adjust') create(@Body() body: CreatePaymentReminderDto, @Req() request: RequestWithUser) { return this.service.create(body, request.user); }
  @Patch(':id') @RequirePermissions('finance.debt.adjust') update(@Param('id') id: string, @Body() body: UpdatePaymentReminderDto, @Req() request: RequestWithUser) { return this.service.update(id, body, request.user); }
  @Delete(':id') @RequirePermissions('finance.debt.adjust') remove(@Param('id') id: string, @Req() request: RequestWithUser) { return this.service.remove(id, request.user); }
}
