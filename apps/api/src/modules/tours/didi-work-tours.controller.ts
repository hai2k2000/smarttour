import { Controller, Get, Headers, NotFoundException, Query, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { didiWorkSsoConfig, verifyDidiWorkServiceToken } from '../auth/auth-sso';
import { Public } from '../auth/permissions.decorator';
import { ToursService } from './tours.service';

// Cổng chỉ đọc cho DiDi Work tra tour khi giao việc: không qua phiên người dùng, xác thực bằng token ký khoá chung.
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
}
