import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

// Every field is optional; an empty string clears the stored value.
export class UpdateCompanySettingDto {
  @IsOptional() @IsString() @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(255) legalName?: string;
  @IsOptional() @IsString() @MaxLength(120) licenseNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) taxCode?: string;
  @IsOptional() @IsString() @MaxLength(120) representative?: string;
  @IsOptional() @IsString() @MaxLength(120) representativeTitle?: string;
  @IsOptional() @IsString() @MaxLength(255) address?: string;
  @IsOptional() @IsString() @MaxLength(120) phone?: string;
  @IsOptional() @ValidateIf((dto: UpdateCompanySettingDto) => Boolean(dto.email?.trim())) @IsEmail() @MaxLength(120) email?: string;
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @IsString() @MaxLength(120) bankAccount?: string;
  @IsOptional() @IsString() @MaxLength(255) branchAddress?: string;
  @IsOptional() @IsString() @MaxLength(120) branchPhone?: string;
  @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  /** Approve receipts created from an order screen at once (TourKit: tự động duyệt). */
  @IsOptional() @IsBoolean() autoApproveOrderReceipts?: boolean;
  /** Email the survey link to customers once their tour has ended. */
  @IsOptional() @IsBoolean() autoSendSurveys?: boolean;
}
