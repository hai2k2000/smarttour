import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/permissions.decorator';
import { GuideRegistrationDto } from './dto/guide-registration.dto';
import { GuideRegistrationService } from './guide-registration.service';

type PublicRequest = { ip?: string; headers?: Record<string, string | string[] | undefined> };

function clientIp(request?: PublicRequest) {
  const realIp = request?.headers?.['x-real-ip'];
  const value = Array.isArray(realIp) ? realIp[0] : realIp;
  return (value?.trim() || request?.ip || 'unknown-ip').toLowerCase();
}

// Guide sign-up page (/dang-ky-hdv/<token>): no login, only works while the link token is active.
@ApiTags('public')
@Public()
@Controller('public/guide-registration')
export class PublicGuideRegistrationController {
  constructor(private readonly service: GuideRegistrationService) {}

  @Get(':token')
  info(@Param('token') token: string) {
    return this.service.publicInfo(token);
  }

  @Post(':token')
  @HttpCode(200)
  register(@Param('token') token: string, @Body() dto: GuideRegistrationDto, @Req() request?: PublicRequest) {
    return this.service.register(token, dto, clientIp(request));
  }
}
