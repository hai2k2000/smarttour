import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, Trimmed } from './tour-guide.dto';

function CompactStrings() {
  return Transform(({ value }) => (Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item.trim() : item)).filter(Boolean) : value));
}

/** What a guide fills in on the public sign-up page. Kept small: no files, no bank details. */
export class GuideRegistrationDto {
  @ApiProperty() @Trimmed() @IsString({ message: 'Họ tên phải là chuỗi' }) @MinLength(2, { message: 'Họ tên tối thiểu 2 ký tự' }) @MaxLength(160, { message: 'Họ tên không được vượt quá 160 ký tự' }) fullName!: string;
  @ApiProperty() @Trimmed() @IsString({ message: 'Số điện thoại phải là chuỗi' }) @Matches(/^[0-9+().\-\s]{6,32}$/, { message: 'Số điện thoại không hợp lệ' }) phone!: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsEmail({}, { message: 'Email không hợp lệ' }) @MaxLength(160, { message: 'Email không được vượt quá 160 ký tự' }) email?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @IsOptional() @IsDateString({}, { message: 'Ngày sinh không hợp lệ' }) birthday?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsIn(['Nam', 'Nữ', 'Khác'], { message: 'Giới tính không hợp lệ' }) gender?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString({ message: 'Địa chỉ phải là chuỗi' }) @MaxLength(300, { message: 'Địa chỉ không được vượt quá 300 ký tự' }) address?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsIn(['Inbound', 'Outbound', 'Nội địa', 'Suốt tuyến', 'Địa phương'], { message: 'Loại hướng dẫn viên không hợp lệ' }) guideType?: string;
  @ApiPropertyOptional({ type: [String] }) @CompactStrings() @IsOptional() @IsArray({ message: 'Ngôn ngữ phải là danh sách' }) @ArrayMaxSize(10, { message: 'Tối đa 10 ngôn ngữ' }) @IsString({ each: true, message: 'Ngôn ngữ phải là chuỗi' }) @MaxLength(40, { each: true, message: 'Tên ngôn ngữ quá dài' }) languages?: string[];
  @ApiPropertyOptional({ type: [String] }) @CompactStrings() @IsOptional() @IsArray({ message: 'Thị trường phải là danh sách' }) @ArrayMaxSize(10, { message: 'Tối đa 10 thị trường' }) @IsString({ each: true, message: 'Thị trường phải là chuỗi' }) @MaxLength(60, { each: true, message: 'Tên thị trường quá dài' }) markets?: string[];
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsIn(['Quốc tế', 'Nội địa', 'Tại điểm'], { message: 'Loại thẻ hướng dẫn viên không hợp lệ' }) cardType?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString({ message: 'Số thẻ phải là chuỗi' }) @MaxLength(80, { message: 'Số thẻ không được vượt quá 80 ký tự' }) cardNumber?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @IsOptional() @IsDateString({}, { message: 'Ngày hết hạn thẻ không hợp lệ' }) cardExpiredDate?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString({ message: 'Số hộ chiếu phải là chuỗi' }) @MaxLength(80, { message: 'Số hộ chiếu không được vượt quá 80 ký tự' }) passportNo?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @IsOptional() @IsDateString({}, { message: 'Ngày hết hạn hộ chiếu không hợp lệ' }) passportExpiredDate?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString({ message: 'Giới thiệu phải là chuỗi' }) @MaxLength(1000, { message: 'Giới thiệu không được vượt quá 1000 ký tự' }) description?: string;
  /** Honeypot: hidden on the page, so a filled value means a bot. */
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) website?: string;
}

export class GuideApprovalDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT'], { message: 'Quyết định duyệt không hợp lệ' }) decision!: 'APPROVE' | 'REJECT';
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString({ message: 'Lý do phải là chuỗi' }) @MaxLength(500, { message: 'Lý do không được vượt quá 500 ký tự' }) reason?: string;
}
