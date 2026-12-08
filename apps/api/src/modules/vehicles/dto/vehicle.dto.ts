import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { EmptyToUndefined, Trimmed } from '../../tour-guides/dto/tour-guide.dto';

export const VEHICLE_OWNERSHIPS = ['OWNED', 'RENTED'] as const;
export const VEHICLE_SCHEDULE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED'] as const;

export class VehicleBodyDto {
  @ApiPropertyOptional() @Trimmed() @IsOptional() @IsString() @MaxLength(20) plateNumber?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(120) name?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(60) vehicleType?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(80) seats?: number;
  @ApiPropertyOptional({ enum: VEHICLE_OWNERSHIPS }) @IsOptional() @IsIn(VEHICLE_OWNERSHIPS) ownership?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(160) ownerName?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(120) driverName?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(30) driverPhone?: string;
  @ApiPropertyOptional({ nullable: true }) @EmptyToUndefined() @IsOptional() @IsDateString() registrationExpiry?: string | null;
  @ApiPropertyOptional({ nullable: true }) @EmptyToUndefined() @IsOptional() @IsDateString() insuranceExpiry?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ListVehiclesQueryDto {
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional({ enum: ['active', 'inactive', 'all'] }) @EmptyToUndefined() @IsOptional() @IsIn(['active', 'inactive', 'all']) state?: string;
}

export class VehicleScheduleBodyDto {
  @ApiPropertyOptional() @Trimmed() @IsOptional() @IsString() @MaxLength(200) title?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(300) route?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(300) pickupPlace?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endAt?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) passengers?: number;
  @ApiPropertyOptional({ description: 'Order code to link, e.g. LT2612-001' }) @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(60) orderCode?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @IsOptional() @IsUUID() vehicleId?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(120) driverName?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(30) driverPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) revenue?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) cost?: number;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ApproveVehicleScheduleDto {
  @ApiPropertyOptional() @IsUUID() vehicleId!: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(120) driverName?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @Trimmed() @IsOptional() @IsString() @MaxLength(30) driverPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) cost?: number;
}

export class RejectVehicleScheduleDto {
  @ApiPropertyOptional() @Trimmed() @IsString() @MaxLength(500) reason!: string;
}

export class ListVehicleSchedulesQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ enum: VEHICLE_SCHEDULE_STATUSES }) @EmptyToUndefined() @IsOptional() @IsIn(VEHICLE_SCHEDULE_STATUSES) status?: string;
  @ApiPropertyOptional() @EmptyToUndefined() @IsOptional() @IsUUID() vehicleId?: string;
}

export class VehicleReportQueryDto {
  @ApiPropertyOptional() @IsDateString() from!: string;
  @ApiPropertyOptional() @IsDateString() to!: string;
}
