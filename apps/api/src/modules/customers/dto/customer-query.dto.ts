import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { OPPORTUNITY_STAGES } from '../opportunity-stages';

class CustomerQueryBaseDto {
  [key: string]: string | undefined;

  @ApiPropertyOptional({ enum: ['csv', 'xlsx'] })
  @IsOptional()
  @IsIn(['csv', 'xlsx'])
  format?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  take?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  limit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  skip?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  offset?: string;
}

export class CustomerListQueryDto extends CustomerQueryBaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  kind?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  typeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  campaignId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tagId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  createdFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  createdTo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  branch?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  owner?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  unassigned?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  market?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  province?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  gender?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  groupName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  createdBy?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  collaborator?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  agencyType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  companyName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  taxCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string;
}

export class CustomerActivityQueryDto extends CustomerQueryBaseDto {}

export class CustomerCareTaskQueryDto extends CustomerQueryBaseDto {
  @IsOptional() @IsIn(['PENDING', 'DONE', 'CANCELLED']) status?: string;
  @IsOptional() @IsString() owner?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

export class LeadConversionQueryDto {
  @IsOptional() @IsUUID() @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value)) campaignId?: string;
  @IsOptional() @IsString() @MaxLength(100) @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value)) source?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value)) createdFrom?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value)) createdTo?: string;
}

export class OpportunityPipelineQueryDto {
  @IsOptional() @IsIn(OPPORTUNITY_STAGES) stage?: string;
  @IsOptional() @IsString() @MaxLength(180) owner?: string;
  @IsOptional() @IsString() @MaxLength(100) source?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() campaignId?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) closeFrom?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) closeTo?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) take = 200;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) skip = 0;
}
