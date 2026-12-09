import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { BookingApprovalDto, BulkDeparturesDto, BulkPublicPriceDto, CreateOrderDto, SendOrderGroupEmailDto, ListOrdersQueryDto, OrderHoldGroupDto, OrderHoldGroupStatusDto, OrderHoldGroupTransferDto, SendOrderEmailDto, UnlockOrderDto, UpdateOrderDto, UpdateOrderStatusDto } from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('hotel-service-options')
  @RequirePermissions('order.view')
  hotelServiceOptions() {
    return this.ordersService.hotelServiceOptions();
  }

  @Get('service-options')
  @RequirePermissions('order.view')
  serviceOptions() {
    return this.ordersService.serviceOptions();
  }

  @Get('guide-options')
  @RequirePermissions('order.view')
  guideOptions() {
    return this.ordersService.guideOptions();
  }

  @Get('customer-options')
  @RequirePermissions('order.view')
  customerOptions(@Query('search') search: string | undefined, @Req() request: { user?: RequestUser }) {
    return this.ordersService.customerOptions(typeof search === 'string' ? search : undefined, request.user);
  }

  @Get(':type')
  @RequirePermissions('order.view')
  list(@Param('type') type: string, @Query() query: ListOrdersQueryDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.list(type, query, request.user);
  }

  @Get(':type/summary')
  @RequirePermissions('order.view')
  listSummary(@Param('type') type: string, @Query() query: ListOrdersQueryDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.listSummary(type, query, request.user);
  }

  @Get(':type/:id/document')
  @RequirePermissions('order.view', 'order.export')
  document(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.document(type, id, request.user);
  }

  @Get(':type/:id/tour-documents')
  @RequirePermissions('order.view', 'order.export')
  tourDocuments(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.tourDocuments(type, id, request.user);
  }

  @Get(':type/:id/emails')
  @RequirePermissions('order.view')
  emails(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.emails(type, id, request.user);
  }

  @Post(':type/:id/group-email')
  @RequirePermissions('order.view', 'order.export')
  sendGroupEmail(@Param('type') type: string, @Param('id') id: string, @Body() dto: SendOrderGroupEmailDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.sendGroupEmail(type, id, dto, request.user);
  }

  @Post(':type/:id/emails')
  @RequirePermissions('order.view', 'order.export')
  sendEmail(@Param('type') type: string, @Param('id') id: string, @Body() dto: SendOrderEmailDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.sendEmail(type, id, dto, request.user);
  }

  @Get(':type/:id')
  @RequirePermissions('order.view')
  detail(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.detail(type, id, request.user);
  }

  @Post(':type')
  @RequirePermissions('order.manage')
  create(@Param('type') type: string, @Body() dto: CreateOrderDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.create(type, dto, request.user);
  }

  @Put(':type/:id')
  @RequirePermissions('order.manage')
  update(@Param('type') type: string, @Param('id') id: string, @Body() dto: UpdateOrderDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.update(type, id, dto, request.user);
  }

  @Delete(':type/:id')
  @RequirePermissions('order.manage')
  remove(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.remove(type, id, request.user);
  }

  @Patch(':type/:id/status')
  @HttpCode(200)
  @RequirePermissions('order.status.update')
  updateStatus(@Param('type') type: string, @Param('id') id: string, @Body() dto: UpdateOrderStatusDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.updateStatus(type, id, dto.status, request.user);
  }

  @Post(':type/:id/hold-groups')
  @RequirePermissions('order.manage')
  createHoldGroup(@Param('type') type: string, @Param('id') id: string, @Body() dto: OrderHoldGroupDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.createHoldGroup(type, id, dto, request.user);
  }

  @Put(':type/:id/hold-groups/:groupId')
  @RequirePermissions('order.manage')
  updateHoldGroup(@Param('type') type: string, @Param('id') id: string, @Param('groupId') groupId: string, @Body() dto: OrderHoldGroupDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.updateHoldGroup(type, id, groupId, dto, request.user);
  }

  @Post(':type/:id/hold-groups/:groupId/status')
  @HttpCode(200)
  @RequirePermissions('order.manage')
  holdGroupStatus(@Param('type') type: string, @Param('id') id: string, @Param('groupId') groupId: string, @Body() dto: OrderHoldGroupStatusDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.changeHoldGroupStatus(type, id, groupId, dto.status, dto.reason, dto.holdUntil, request.user);
  }

  @Post(':type/:id/booking-approval')
  @HttpCode(200)
  @RequirePermissions('order.booking.approve')
  bookingApproval(@Param('type') type: string, @Param('id') id: string, @Body() dto: BookingApprovalDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.bookingApproval(type, id, dto, request.user);
  }

  @Post(':type/:id/bulk-public-price')
  @HttpCode(200)
  @RequirePermissions('order.manage')
  bulkPublicPrice(@Param('type') type: string, @Param('id') id: string, @Body() dto: BulkPublicPriceDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.bulkPublicPrice(type, id, dto, request.user);
  }

  @Post(':type/:id/bulk-departures')
  @RequirePermissions('order.manage')
  bulkDepartures(@Param('type') type: string, @Param('id') id: string, @Body() dto: BulkDeparturesDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.bulkDepartures(type, id, dto, request.user);
  }

  @Post(':type/:id/hold-groups/:groupId/transfer')
  @HttpCode(200)
  @RequirePermissions('order.manage')
  transferHoldGroup(@Param('type') type: string, @Param('id') id: string, @Param('groupId') groupId: string, @Body() dto: OrderHoldGroupTransferDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.transferHoldGroup(type, id, groupId, dto.targetOrderId, request.user);
  }

  @Post(':type/:id/copy')
  @RequirePermissions('order.manage')
  copy(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.copy(type, id, request.user);
  }

  @Post(':type/:id/settle')
  @HttpCode(200)
  @RequirePermissions('order.settle')
  settle(@Param('type') type: string, @Param('id') id: string, @Req() request: { user?: RequestUser }) {
    return this.ordersService.settle(type, id, request.user);
  }

  @Post(':type/:id/unlock')
  @HttpCode(200)
  @RequirePermissions('order.unlock')
  unlock(@Param('type') type: string, @Param('id') id: string, @Body() dto: UnlockOrderDto, @Req() request: { user?: RequestUser }) {
    return this.ordersService.unlock(type, id, dto, request.user);
  }
}
