import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { QuoteCostType, QuoteStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { TOUR_QUOTE_ORDER_TYPES, TourQuoteOrderType } from '../tour-quote-order';
import { ArrayMaxSize, IsArray, IsEmail, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

class QuoteCostItemDto {
  @ApiProperty({ enum: QuoteCostType })
  @IsEnum(QuoteCostType)
  costType!: QuoteCostType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serviceType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  serviceCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  paxPerRoom?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  exchangeRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  vat?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

class QuoteItineraryDto {
  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  dayNo!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;
}

export class CreateQuoteTourDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  quoteCode!: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  tourCode!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tourName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  route?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  marketGroup?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  exchangeRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  bookingDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  paymentDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departureDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  returnDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  customerEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  customerNote?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) guideRequirement?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) giftNote?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) handoverDocs?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) surveyQuestions?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  operatorOwner?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  collaborator?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  adultQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  childQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  infantQty?: number;

  @ApiPropertyOptional({ type: [Number], description: 'Group sizes to price the quote at, e.g. [20, 25, 30].' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  paxTiers?: number[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  profit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  commission?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  discount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  childPricePercent?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  infantPricePercent?: number;

  @ApiPropertyOptional({ type: [QuoteCostItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteCostItemDto)
  costItems?: QuoteCostItemDto[];

  @ApiPropertyOptional({ type: [QuoteItineraryDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteItineraryDto)
  itineraries?: QuoteItineraryDto[];
}

export class UpdateQuoteTourDto extends PartialType(CreateQuoteTourDto) {}

export class QuoteApprovalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  approvalNote?: string;
}

export class ConvertTourQuoteDto {
  @ApiPropertyOptional({ enum: TOUR_QUOTE_ORDER_TYPES, default: 'landtours' })
  @IsOptional()
  @IsIn(TOUR_QUOTE_ORDER_TYPES)
  orderType?: TourQuoteOrderType;

  /** Final guest counts when the quote was priced for a range; the order is priced at this group size. */
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  adultQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  childQty?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  infantQty?: number;
}

export class UpdateQuoteStatusDto {
  @ApiProperty({ enum: QuoteStatus })
  @IsEnum(QuoteStatus)
  status!: QuoteStatus;
}

export class TourQuoteCommentDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content!: string;

  @ApiPropertyOptional({ type: [String], description: 'Staff user ids to notify (@mention)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  mentionUserIds?: string[];
}
