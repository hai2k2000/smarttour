import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { BookingApprovalStatus, FlightTicketStatus, HotelBookingStage, OrderCostStatus, OrderHoldGroupStatus, SalesChannel, OrderServiceStatus, OrderStatus, VisaStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { LIST_SEARCH_MAX_LENGTH } from '../../list-search';
import { ORDER_LIST_BUCKETS, OrderListBucket } from '../order-list-buckets';
import { ORDER_EMAIL_DOCUMENT_KINDS, ORDER_EMAIL_MAX_DOCUMENT_CHARS, ORDER_EMAIL_MAX_RECIPIENTS } from '../order-emails';

const ID_MAX = 80;
const CODE_MAX = 80;
const NAME_MAX = 220;
const SHORT_TEXT_MAX = 120;
const MEDIUM_TEXT_MAX = 500;
const LONG_TEXT_MAX = 5000;
const PHONE_MAX = 40;
const EMAIL_MAX = 160;
export const DEFAULT_ORDERS_TAKE = 100;
export const MAX_ORDERS_TAKE = 200;

export class ListOrdersQueryDto {
  @ApiPropertyOptional({ maxLength: LIST_SEARCH_MAX_LENGTH })
  @IsOptional()
  @IsString({ message: 'Từ khóa tìm kiếm đơn hàng phải là chuỗi' })
  @MaxLength(LIST_SEARCH_MAX_LENGTH, { message: `Từ khóa tìm kiếm đơn hàng không được vượt quá ${LIST_SEARCH_MAX_LENGTH} ký tự` })
  search?: string;

  @ApiPropertyOptional({ default: DEFAULT_ORDERS_TAKE, minimum: 1, maximum: MAX_ORDERS_TAKE })
  @Type(() => Number)
  @IsOptional()
  @IsInt({ message: 'Số đơn hàng mỗi trang phải là số nguyên' })
  @Min(1, { message: 'Số đơn hàng mỗi trang phải lớn hơn 0' })
  @Max(MAX_ORDERS_TAKE, { message: `Số đơn hàng mỗi trang không được vượt quá ${MAX_ORDERS_TAKE}` })
  @ApiPropertyOptional({ enum: VisaStatus }) @IsOptional() @IsEnum(VisaStatus) visaStatus?: VisaStatus;
  @ApiPropertyOptional({ enum: SalesChannel }) @IsOptional() @IsEnum(SalesChannel) salesChannel?: SalesChannel;
  @ApiPropertyOptional({ enum: FlightTicketStatus }) @IsOptional() @IsEnum(FlightTicketStatus) ticketStatus?: FlightTicketStatus;
  @ApiPropertyOptional({ enum: ORDER_LIST_BUCKETS }) @IsOptional() @IsIn(ORDER_LIST_BUCKETS, { message: 'Bộ lọc danh sách đơn không hợp lệ' }) bucket?: OrderListBucket;

  take?: number;
}

class OrderGuideDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) guideId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) guideName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(PHONE_MAX) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) language?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
  @ApiPropertyOptional({ description: 'Tạm ứng cho HDV' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) advanceAmount?: number;
  @ApiPropertyOptional({ description: 'HDV thu hộ' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) collectedAmount?: number;
  @ApiPropertyOptional({ description: 'HDV chi hộ' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) spentAmount?: number;
  @ApiPropertyOptional({ enum: ['', 'SETTLED'] }) @IsOptional() @IsIn(['', 'SETTLED']) settlementStatus?: string;
}

class OrderSalesItemDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) serviceType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) supplierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) description?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) serviceCount?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) unitPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) vat?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderOperationItemDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) serviceType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) supplierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(CODE_MAX) bookingCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() serviceDate?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) netPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) vat?: number;
  @ApiPropertyOptional({ enum: OrderServiceStatus }) @IsOptional() @IsEnum(OrderServiceStatus) status?: OrderServiceStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderBudgetItemDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) serviceType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) supplierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) description?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) serviceCount?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) netPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) vat?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderMemberDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(NAME_MAX) fullName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() birthday?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(PHONE_MAX) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(EMAIL_MAX) email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) identityNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() issuedDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expiryDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) nationality?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) passengerType?: string;
  @ApiPropertyOptional({ description: 'Air ticket number once issued' }) @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) ticketNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
  @ApiPropertyOptional({ description: 'FIT hold group of this member (same order only)' }) @IsOptional() @IsString() @MaxLength(ID_MAX) holdGroupId?: string;
}

class OrderItineraryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiProperty() @Type(() => Number) @IsInt() @Min(1) dayNo!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(LONG_TEXT_MAX) content?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) period?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) destination?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) meals?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) hotel?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) restaurant?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) services?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderProfitShareDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) staffName?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) percent?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderHandoverItemDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(NAME_MAX) itemName!: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderSurveyQuestionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(MEDIUM_TEXT_MAX) question!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

class OrderTermDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) id?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) language?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(LONG_TEXT_MAX) terms?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) notes?: string;
}

export class CreateOrderDto {
  @ApiPropertyOptional({ enum: SalesChannel }) @IsOptional() @IsEnum(SalesChannel) salesChannel?: SalesChannel;
  /** Leave blank on create to generate it from the order code pattern (Cài đặt → Mã đơn hàng). */
  @ApiPropertyOptional() @Transform(({ value }) => (typeof value === 'string' && !value.trim() ? undefined : value)) @IsOptional() @IsString() @MinLength(2) @MaxLength(CODE_MAX) systemCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(CODE_MAX) tourCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(CODE_MAX) holdCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) ticketType?: string;
  @ApiPropertyOptional({ enum: FlightTicketStatus }) @IsOptional() @IsEnum(FlightTicketStatus) ticketStatus?: FlightTicketStatus;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(NAME_MAX) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) route?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) marketGroup?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() bookingDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() paymentDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endDate?: string;
  @ApiPropertyOptional({ enum: OrderStatus }) @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @ApiPropertyOptional({ enum: OrderCostStatus }) @IsOptional() @IsEnum(OrderCostStatus) costStatus?: OrderCostStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) tourCategory?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(12) currency?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() exchangeRate?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) createdBy?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() createdDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) branch?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) department?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) customerName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) customerType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(PHONE_MAX) customerPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(EMAIL_MAX) customerEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) customerAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) agencyName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) collaborator?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) operatorOwner?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) adultQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) childQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) infantQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) roomClass?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) servicePackage?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) transportType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) pickupPoint?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) dropoffPoint?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) seatTotal?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) seatHeld?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) seatSold?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowOverbooking?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() publicSchedule?: boolean;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) publicPrice?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() receiveDeadline?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() closeDeadline?: string;
  @ApiPropertyOptional({ enum: HotelBookingStage }) @IsOptional() @IsEnum(HotelBookingStage) hotelStage?: HotelBookingStage;
  @ApiPropertyOptional({ enum: VisaStatus }) @IsOptional() @IsEnum(VisaStatus) visaStatus?: VisaStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) visaCountry?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) visaType?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() visaSubmittedAt?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) visaProcessingDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() visaReturnDate?: string;
  @ApiPropertyOptional({ description: 'Group flights: airline holding the seats' }) @IsOptional() @IsString() @MaxLength(SHORT_TEXT_MAX) airline?: string;
  @ApiPropertyOptional({ description: 'Group flights: deposit owed to the airline' }) @IsOptional() @Type(() => Number) @IsNumber() @Min(0) depositAmount?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() depositDeadline?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() nameDeadline?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() ticketDeadline?: string | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) paidAmount?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) paidCost?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() commission?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(LONG_TEXT_MAX) note?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(LONG_TEXT_MAX) handoverRequest?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(LONG_TEXT_MAX) surveyDescription?: string;
  @ApiPropertyOptional({ type: [OrderGuideDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderGuideDto) guides?: OrderGuideDto[];
  @ApiPropertyOptional({ type: [OrderSalesItemDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderSalesItemDto) salesItems?: OrderSalesItemDto[];
  @ApiPropertyOptional({ type: [OrderOperationItemDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderOperationItemDto) operationItems?: OrderOperationItemDto[];
  @ApiPropertyOptional({ type: [OrderBudgetItemDto], description: 'Sales estimate (dự trù); not counted in revenue or cost' }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderBudgetItemDto) budgetItems?: OrderBudgetItemDto[];
  @ApiPropertyOptional({ type: [OrderMemberDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderMemberDto) members?: OrderMemberDto[];
  @ApiPropertyOptional({ type: [OrderItineraryDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderItineraryDto) itineraries?: OrderItineraryDto[];
  @ApiPropertyOptional({ type: [OrderHandoverItemDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderHandoverItemDto) handoverItems?: OrderHandoverItemDto[];
  @ApiPropertyOptional({ type: [OrderProfitShareDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderProfitShareDto) profitShares?: OrderProfitShareDto[];
  @ApiPropertyOptional({ type: [OrderSurveyQuestionDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderSurveyQuestionDto) surveyQuestions?: OrderSurveyQuestionDto[];
  @ApiPropertyOptional({ type: [OrderTermDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => OrderTermDto) terms?: OrderTermDto[];
}

export class UpdateOrderDto extends PartialType(CreateOrderDto) {}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus }) @IsEnum(OrderStatus) status!: OrderStatus;
}

export class UnlockOrderDto {
  @ApiPropertyOptional() @IsOptional() @IsString() actor?: string;
  @ApiProperty() @IsString() @MinLength(2) reason!: string;
}

export class OrderHoldGroupDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(CODE_MAX) code?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(ID_MAX) customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) agencyName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) contactName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(PHONE_MAX) contactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() @MaxLength(EMAIL_MAX) contactEmail?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) adultQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) childQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) infantQty?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) adultPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) childPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) infantPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) surcharge?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) discount?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) depositRequired?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() holdUntil?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() depositDeadline?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(NAME_MAX) salesOwner?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) note?: string;
}

export class OrderHoldGroupStatusDto {
  @ApiProperty({ enum: OrderHoldGroupStatus }) @IsEnum(OrderHoldGroupStatus) status!: OrderHoldGroupStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) reason?: string;
  @ApiPropertyOptional({ description: 'New hold time when re-holding an expired group' }) @IsOptional() @IsDateString() holdUntil?: string;
}

export class BookingApprovalDto {
  @ApiProperty({ enum: BookingApprovalStatus }) @IsEnum(BookingApprovalStatus) decision!: BookingApprovalStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(MEDIUM_TEXT_MAX) reason?: string;
}

export class BulkPublicPriceDto {
  @ApiProperty() @IsDateString() fromDate!: string;
  @ApiProperty() @IsDateString() toDate!: string;
  @ApiProperty({ enum: ['SET', 'PERCENT', 'AMOUNT'] }) @IsIn(['SET', 'PERCENT', 'AMOUNT']) mode!: 'SET' | 'PERCENT' | 'AMOUNT';
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(-1_000_000_000) @Max(1_000_000_000) value!: number;
  @ApiPropertyOptional({ description: 'Only count and list what would change' }) @IsOptional() @IsBoolean() dryRun?: boolean;
}

export class BulkDeparturesDto {
  @ApiProperty() @IsDateString() fromDate!: string;
  @ApiProperty() @IsDateString() toDate!: string;
  @ApiProperty({ type: [Number], description: '0 = Sunday ... 6 = Saturday' })
  @IsArray() @ArrayMinSize(1, { message: 'Chọn ít nhất một thứ trong tuần' }) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  weekdays!: number[];
  @ApiPropertyOptional({ description: 'Copy the estimate and operation tables of the template (default true)' }) @IsOptional() @IsBoolean() copyCosts?: boolean;
}

export class OrderHoldGroupTransferDto {
  @ApiProperty({ description: 'FIT order (departure) the group moves to' }) @IsString() @MinLength(1) @MaxLength(64) targetOrderId!: string;
}

export class SendOrderGroupEmailDto {
  @ApiProperty() @IsString() @MinLength(1, { message: 'Nhập tiêu đề email' }) @MaxLength(200) subject!: string;
  @ApiProperty() @IsString() @MinLength(1, { message: 'Nhập nội dung email' }) @MaxLength(10000) message!: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() includeCustomer?: boolean;
}

export class SendOrderEmailDto {
  @ApiProperty({ enum: ORDER_EMAIL_DOCUMENT_KINDS })
  @IsIn(ORDER_EMAIL_DOCUMENT_KINDS, { message: 'Loại chứng từ không hợp lệ' })
  documentKind!: (typeof ORDER_EMAIL_DOCUMENT_KINDS)[number];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Cần ít nhất một người nhận' })
  @ArrayMaxSize(ORDER_EMAIL_MAX_RECIPIENTS, { message: `Tối đa ${ORDER_EMAIL_MAX_RECIPIENTS} người nhận` })
  @IsEmail({}, { each: true, message: 'Email người nhận không hợp lệ' })
  @MaxLength(254, { each: true })
  to!: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ORDER_EMAIL_MAX_RECIPIENTS, { message: `Tối đa ${ORDER_EMAIL_MAX_RECIPIENTS} email CC` })
  @IsEmail({}, { each: true, message: 'Email CC không hợp lệ' })
  @MaxLength(254, { each: true })
  cc?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Cần tiêu đề email' })
  @MaxLength(200)
  subject!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  message?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  fileName?: string;

  @ApiProperty({ description: 'Rendered document HTML, attached as a Word file' })
  @IsString()
  @MinLength(1)
  @MaxLength(ORDER_EMAIL_MAX_DOCUMENT_CHARS, { message: 'Chứng từ quá lớn để gửi email' })
  documentHtml!: string;
}
