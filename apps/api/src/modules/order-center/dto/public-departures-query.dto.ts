import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const PUBLIC_DEPARTURE_STATUSES = ['UPCOMING', 'RUNNING', 'AVAILABLE', 'FULL'] as const;
export type PublicDepartureStatus = (typeof PUBLIC_DEPARTURE_STATUSES)[number];

export class PublicDeparturesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  region?: string;

  @ApiPropertyOptional({ enum: PUBLIC_DEPARTURE_STATUSES })
  @IsOptional()
  @IsIn(PUBLIC_DEPARTURE_STATUSES)
  status?: PublicDepartureStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: 1000, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  take?: number;
}
