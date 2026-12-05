import { PaymentInstallmentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export const reminderLevels = ['SOS', 'LEVEL1', 'TODAY', 'SOON', 'ON_TIME'] as const;
export type ReminderLevel = (typeof reminderLevels)[number];

export class PaymentRemindersQueryDto {
  @IsOptional() @IsEnum(PaymentInstallmentStatus) status?: PaymentInstallmentStatus;
  @IsOptional() @IsIn(reminderLevels) level?: ReminderLevel;
  @IsOptional() @IsString() owner?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(30) slaDays = 3;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(500) take = 100;
}

export class CreatePaymentReminderDto {
  @IsUUID() orderId!: string;
  @IsString() @IsNotEmpty() @MaxLength(120) label!: string;
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
  @IsDateString() dueAt!: string;
  @IsOptional() @IsString() owner?: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @Type(() => Number) @IsOptional() @IsInt() sortOrder?: number;
}

export class UpdatePaymentReminderDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) label?: string;
  @Type(() => Number) @IsOptional() @IsNumber() @IsPositive() amount?: number;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsEnum(PaymentInstallmentStatus) status?: PaymentInstallmentStatus;
  @IsOptional() @IsString() owner?: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @Type(() => Number) @IsOptional() @IsInt() sortOrder?: number;
}
