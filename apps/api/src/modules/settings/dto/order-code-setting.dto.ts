import { ApiProperty } from '@nestjs/swagger';
import { OrderType } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsString, MaxLength, ValidateNested } from 'class-validator';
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
