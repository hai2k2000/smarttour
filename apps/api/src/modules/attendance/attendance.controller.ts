import { Body, Controller, Get, HttpCode, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { RequestUser } from '../auth/data-scope';
import { RequirePermissions } from '../auth/permissions.decorator';
import { AttendanceService } from './attendance.service';

class AttendanceNoteDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class AttendanceMonthQueryDto {
  @IsOptional() @IsString() @MaxLength(7) month?: string;
}

type Request = { user?: RequestUser };

/** Mỗi người tự chấm công cho mình (không cần quyền riêng); xem bảng của mọi người cần attendance.view. */
@ApiTags('attendance')
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly service: AttendanceService) {}

  @Get('me')
  mine(@Query() query: AttendanceMonthQueryDto, @Req() request: Request) {
    return this.service.mine(this.user(request), query.month);
  }

  @Post('check-in')
  @HttpCode(200)
  checkIn(@Body() dto: AttendanceNoteDto, @Req() request: Request) {
    return this.service.checkIn(this.user(request), dto?.note);
  }

  @Post('check-out')
  @HttpCode(200)
  checkOut(@Body() dto: AttendanceNoteDto, @Req() request: Request) {
    return this.service.checkOut(this.user(request), dto?.note);
  }

  @Get('team')
  @RequirePermissions('attendance.view')
  team(@Query() query: AttendanceMonthQueryDto, @Req() request: Request) {
    return this.service.team(this.user(request), query.month);
  }

  private user(request: Request) {
    if (!request.user) throw new UnauthorizedException();
    return request.user;
  }
}
