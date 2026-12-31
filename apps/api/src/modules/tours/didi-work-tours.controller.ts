import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { didiWorkSsoConfig, signDidiWorkServiceToken, verifyDidiWorkServiceToken } from '../auth/auth-sso';
import { RequestUser } from '../auth/data-scope';
import { Public, RequirePermissions } from '../auth/permissions.decorator';
import { ToursService } from './tours.service';

// Trao đổi dữ liệu với DiDi Work, cả hai chiều đều chỉ đọc và xác thực bằng token ký khoá chung.
@ApiTags('integrations')
@Controller('integrations/didi-work')
export class DidiWorkToursController {
  constructor(private readonly toursService: ToursService) {}

  @Get('tours')
  @Public()
  async tours(@Headers('authorization') authorization: string | undefined, @Query('search') search?: string) {
    const config = didiWorkSsoConfig();
    if (!config) throw new NotFoundException('Chưa cấu hình kết nối DiDi Work');
    if (!verifyDidiWorkServiceToken(authorization, config.secret)) throw new UnauthorizedException('Token DiDi Work không hợp lệ');
    const rows = await this.toursService.list({ search: typeof search === 'string' ? search.slice(0, 80) : undefined });
    // Chỉ trả các trường DiDi Work cần, không kèm khách hàng hay tiền.
    return rows.slice(0, 50).map((tour) => ({
      systemCode: tour.systemCode,
      tourCode: tour.tourCode,
      name: tour.name,
      startDate: tour.startDate,
      endDate: tour.endDate,
      status: tour.status,
      route: tour.route,
    }));
  }

  // Tiến độ việc bên DiDi Work của các đơn hàng đang xem; DiDi Work lỗi thì trả rỗng để trang đơn hàng vẫn dùng được.
  @Post('progress')
  @HttpCode(200)
  @RequirePermissions('order.view')
  async progress(@Body() body: { orderIds?: unknown }, @Req() request?: { user?: RequestUser }) {
    const config = didiWorkSsoConfig();
    const orderIds = Array.isArray(body?.orderIds) ? body.orderIds.filter((id): id is string => typeof id === 'string').slice(0, 500) : [];
    if (!config || !orderIds.length) return { url: config?.url || '', items: {} };
    const tours = (await this.toursService.codesForOrders(orderIds, request?.user)).filter((tour) => tour.orderId);
    const items: Record<string, unknown> = {};
    try {
      const response = await fetch(`${config.url}/api/smarttour/progress`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${signDidiWorkServiceToken(config.secret)}` },
        body: JSON.stringify({ tours: tours.map(({ tourCode, systemCode }) => ({ tourCode, systemCode })) }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`DiDi Work lỗi ${response.status}`);
      const data = (await response.json()) as { items?: unknown[] };
      tours.forEach((tour, index) => {
        const item = data.items?.[index];
        if (item && tour.orderId) items[tour.orderId] = item;
      });
    } catch (error) {
      console.error('DiDi Work progress', error instanceof Error ? error.message : error);
    }
    return { url: config.url, items };
  }
}
