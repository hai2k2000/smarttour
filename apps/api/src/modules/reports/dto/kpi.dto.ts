import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const KPI_SCOPES = ['EMPLOYEE', 'BRANCH'] as const;
const KPI_PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;

export class KpiQueryDto {
  @Matches(KPI_PERIOD)
  period!: string;

  @IsIn(KPI_SCOPES)
  scope!: 'EMPLOYEE' | 'BRANCH';
}

export class KpiTargetDto extends KpiQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  targetName!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  revenueTarget!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  orderTarget!: number;

  /** Percent of the KPI score that comes from revenue; the order count gets the rest. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  revenueWeight?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class KpiCopyDto {
  @Matches(KPI_PERIOD)
  fromPeriod!: string;

  @Matches(KPI_PERIOD)
  toPeriod!: string;

  @IsIn(KPI_SCOPES)
  scope!: 'EMPLOYEE' | 'BRANCH';
}