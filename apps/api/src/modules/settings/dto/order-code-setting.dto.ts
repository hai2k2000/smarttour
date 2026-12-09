import { ApiProperty } from '@nestjs/swagger';
import { OrderType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { ORDER_CODE_PATTERN_MAX } from '../../orders/order-codes';

class OrderCodePatternDto {
  @ApiProperty({ enum: OrderType }) @IsEnum(OrderType, { message: 'Loại đơn không hợp lệ' }) type!: OrderType;
  /** Empty string = go back to the built-in default. */
  @ApiProperty() @IsString({ message: 'Cấu trúc mã đơn phải là chuỗi' }) @MaxLength(ORDER_CODE_PATTERN_MAX, { message: `Cấu trúc mã đơn tối đa ${ORDER_CODE_PATTERN_MAX} ký tự` }) pattern!: string;
}

export class UpdateOrderCodeSettingsDto {
  @ApiProperty({ type: [OrderCodePatternDto] })
  @IsArray({ message: 'Danh sách cấu trúc mã đơn phải là mảng' })
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => OrderCodePatternDto)
  items!: OrderCodePatternDto[];
}

export const ORDER_TERM_LANGUAGES = ['VN', 'EN'] as const;

class OrderTermTemplateDto {
  @ApiProperty({ enum: OrderType }) @IsEnum(OrderType, { message: 'Loại đơn không hợp lệ' }) type!: OrderType;
  @ApiProperty({ enum: ORDER_TERM_LANGUAGES }) @IsIn(ORDER_TERM_LANGUAGES, { message: 'Ngôn ngữ điều khoản không hợp lệ' }) language!: (typeof ORDER_TERM_LANGUAGES)[number];
  @ApiProperty() @IsString({ message: 'Điều khoản phải là chuỗi' }) @MaxLength(20000, { message: 'Điều khoản tối đa 20000 ký tự' }) terms!: string;
  @ApiProperty() @IsString({ message: 'Lưu ý phải là chuỗi' }) @MaxLength(5000, { message: 'Lưu ý tối đa 5000 ký tự' }) notes!: string;
}

export class UpdateOrderTermTemplatesDto {
  @ApiProperty({ type: [OrderTermTemplateDto] })
  @IsArray({ message: 'Danh sách điều khoản phải là mảng' })
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => OrderTermTemplateDto)
  items!: OrderTermTemplateDto[];
}

export class FinanceCatalogItemDto {
  @IsString() @MaxLength(20) kind!: string;
  @IsString() @MaxLength(40) code!: string;
  @IsOptional() @IsString() @MaxLength(80) label?: string | null;
  @IsBoolean() active!: boolean;
}

export class UpdateFinanceCatalogDto {
  @IsArray() @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => FinanceCatalogItemDto) items!: FinanceCatalogItemDto[];
}

export class EmailTemplateDto {
  // Empty values are rejected in the service so the message names the template fields.
  @IsString() @MaxLength(120) name!: string;
  @IsString() @MaxLength(200) subject!: string;
  @IsString() @MaxLength(5000) body!: string;
}
