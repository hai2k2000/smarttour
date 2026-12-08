import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/permissions.decorator';
import { PublicSurveyDto } from './dto/public-survey.dto';
import { OrderSurveyService } from './order-survey.service';

type PublicRequest = { ip?: string; headers?: Record<string, string | string[] | undefined> };

function clientIp(request?: PublicRequest) {
  const realIp = request?.headers?.['x-real-ip'];
  const value = Array.isArray(realIp) ? realIp[0] : realIp;
  return (value?.trim() || request?.ip || 'unknown-ip').toLowerCase();
}

// Customer survey page (/khao-sat/<token>): no login; the token is the order's secret survey link.
@ApiTags('public')
@Public()
@Controller('public/surveys')
export class PublicSurveyController {
  constructor(private readonly surveys: OrderSurveyService) {}

  @Get(':token')
  info(@Param('token') token: string) {
    return this.surveys.publicInfo(token);
  }

  @Post(':token')
  @HttpCode(200)
  submit(@Param('token') token: string, @Body() dto: PublicSurveyDto, @Req() request?: PublicRequest) {
    return this.surveys.submit(token, dto, clientIp(request));
  }
}
