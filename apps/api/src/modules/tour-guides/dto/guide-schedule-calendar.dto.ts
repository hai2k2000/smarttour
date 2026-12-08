import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { EmptyToUndefined, Trimmed } from './tour-guide.dto';

export const GUIDE_CALENDAR_SCHEDULE_STATUSES = ['AVAILABLE', 'BUSY', 'CONFIRMED', 'OPERATING', 'COMPLETED', 'CANCELLED'] as const;

export class GuideScheduleCalendarQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ maxLength: 100 }) @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(100) marketGroup?: string;
  @ApiPropertyOptional({ maxLength: 100 }) @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ enum: GUIDE_CALENDAR_SCHEDULE_STATUSES }) @EmptyToUndefined() @Trimmed() @IsOptional() @IsIn(GUIDE_CALENDAR_SCHEDULE_STATUSES) status?: string;
}

export class GuideReportQueryDto {
  @ApiPropertyOptional() @IsDateString() from!: string;
  @ApiPropertyOptional() @IsDateString() to!: string;
}
