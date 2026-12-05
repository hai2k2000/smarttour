import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { RequirePermissions } from '../auth/permissions.decorator';
import { RequestUser } from '../auth/data-scope';
import { CustomerFeedbackService } from './customer-feedback.service';
import { BulkCustomerFeedbackDto, CreateCustomerFeedbackDto, CustomerFeedbackQueryDto, UpdateCustomerFeedbackDto } from './dto/customer-feedback.dto';
type RequestWithUser = { user?: RequestUser };
@Controller('customer-feedback')
export class CustomerFeedbackController {
  constructor(private readonly service: CustomerFeedbackService) {}
  @Get() @RequirePermissions('customer.view') list(@Query() query: CustomerFeedbackQueryDto, @Req() req: RequestWithUser) { return this.service.list(query, req.user); }
  @Get('by-order') @RequirePermissions('customer.view') byOrder(@Query() query: CustomerFeedbackQueryDto, @Req() req: RequestWithUser) { return this.service.byOrder(query, req.user); }
  @Post() @RequirePermissions('customer.manage') create(@Body() dto: CreateCustomerFeedbackDto, @Req() req: RequestWithUser) { return this.service.create(dto, req.user); }
  @Post('bulk') @RequirePermissions('customer.manage') bulk(@Body() dto: BulkCustomerFeedbackDto, @Req() req: RequestWithUser) { return this.service.bulk(dto, req.user); }
  @Patch(':id') @RequirePermissions('customer.manage') update(@Param('id') id: string, @Body() dto: UpdateCustomerFeedbackDto, @Req() req: RequestWithUser) { return this.service.update(id, dto, req.user); }
  @Patch(':id/claim') @RequirePermissions('customer.manage') claim(@Param('id') id: string, @Req() req: RequestWithUser) { return this.service.claim(id, req.user); }
  @Delete(':id') @RequirePermissions('customer.manage') remove(@Param('id') id: string, @Req() req: RequestWithUser) { return this.service.remove(id, req.user); }
}
