import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { OrderType } from '@prisma/client';

export const COMMISSION_RULE_BASES = ['REVENUE', 'PROFIT'] as const;
export const COMMISSION_RULE_MILESTONES = ['CREATED', 'CHECK_IN', 'CHECK_OUT', 'PAYMENT_FULL', 'APPROVED'] as const;
const emptyToNull = ({ value }: { value: unknown }) => value === '' || value == null ? null : value;
const trimName = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CommissionRuleBodyDto {
  @Transform(trimName)
  @IsString() @MinLength(1) @MaxLength(120)
  name!: string;

  @Transform(emptyToNull)
  @IsOptional() @IsEnum(OrderType)
  productType?: OrderType | null;

  @IsIn(COMMISSION_RULE_BASES)
  basis!: (typeof COMMISSION_RULE_BASES)[number];

  @IsIn(COMMISSION_RULE_MILESTONES)
  milestoneType!: (typeof COMMISSION_RULE_MILESTONES)[number];

  @Type(() => Number) @IsNumber({ allowInfinity: false, allowNaN: false }) @Min(0) @Max(100)
  ratePercent!: number;

  @Transform(emptyToNull)
  @IsOptional() @Type(() => Number) @IsNumber({ allowInfinity: false, allowNaN: false }) @Min(0)
  minRevenue?: number | null;

  @Transform(emptyToNull)
  @IsOptional() @Type(() => Number) @IsNumber({ allowInfinity: false, allowNaN: false }) @Min(0)
  maxRevenue?: number | null;

  @IsOptional() @IsBoolean()
  isActive?: boolean;
}

export class CommissionRuleQueryDto {
  @IsOptional() @IsEnum(OrderType)
  productType?: OrderType;

  @IsOptional() @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';
}

export class CommissionRuleActiveDto {
  @IsBoolean()
  isActive!: boolean;
}
