import { FeedbackStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class CustomerFeedbackQueryDto {
  @IsOptional() @IsEnum(FeedbackStatus) status?: FeedbackStatus;
  @IsOptional() @IsUUID() orderId?: string;
  @IsOptional() @IsUUID() customerId?: string;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(5) scoreMax?: number;
  @IsOptional() @IsString() @MaxLength(120) careOwner?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(500) take = 100;
}

export class CreateCustomerFeedbackDto {
  @IsUUID() orderId!: string;
  @IsString() @IsNotEmpty() @MaxLength(120) memberName!: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsUUID() customerId?: string;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(5) score?: number | null;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
  @IsOptional() @IsString() @MaxLength(50) channel?: string;
  @IsOptional() @IsString() @MaxLength(120) careOwner?: string;
}

export class BulkMemberDto {
  @IsString() @IsNotEmpty() @MaxLength(120) memberName!: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}

export class BulkCustomerFeedbackDto {
  @IsUUID() orderId!: string;
  @ValidateNested({ each: true }) @Type(() => BulkMemberDto) @ArrayMaxSize(200) members!: BulkMemberDto[];
}

export class UpdateCustomerFeedbackDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) memberName?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsUUID() customerId?: string | null;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(5) score?: number | null;
  @IsOptional() @IsString() @MaxLength(2000) comment?: string;
  @IsOptional() @IsString() @MaxLength(50) channel?: string;
  @IsOptional() @IsString() @MaxLength(120) careOwner?: string | null;
}
