import { Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { OrderSurveyService } from './order-survey.service';

/** Survey link actions on the order screen (step "Phiếu đánh giá dịch vụ"). */
@ApiTags('customer-feedback')
@Controller('customer-feedback/surveys')
export class OrderSurveyController {
  constructor(private readonly surveys: OrderSurveyService) {}

  @Post(':orderId/link')
  @HttpCode(200)
  @RequirePermissions('order.manage')
  link(@Param('orderId') orderId: string, @Req() request: { user?: RequestUser }) {
    return this.surveys.link(orderId, request.user);
  }

  @Post(':orderId/send')
  @HttpCode(200)
  @RequirePermissions('order.manage')
  send(@Param('orderId') orderId: string, @Req() request: { user?: RequestUser }) {
    return this.surveys.sendNow(orderId, request.user);
  }
}
