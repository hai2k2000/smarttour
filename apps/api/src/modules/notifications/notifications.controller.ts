import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsString } from 'class-validator';
import { RequestUser } from '../auth/data-scope';
import { NotificationsService } from './notifications.service';

class MarkNotificationsReadDto {
  @ApiPropertyOptional({ type: [String], description: 'Leave out to mark every notification read' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  ids?: string[];
}

/** Topbar bell: each signed-in user sees only their own notifications and to-dos (no extra permission needed). */
@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  summary(@Req() request: { user?: RequestUser }) {
    return this.notifications.summary(this.user(request));
  }

  @Post('read')
  @HttpCode(200)
  markRead(@Body() dto: MarkNotificationsReadDto, @Req() request: { user?: RequestUser }) {
    return this.notifications.markRead(this.user(request), dto?.ids);
  }

  private user(request: { user?: RequestUser }) {
    if (!request.user) throw new UnauthorizedException();
    return request.user;
  }
}
