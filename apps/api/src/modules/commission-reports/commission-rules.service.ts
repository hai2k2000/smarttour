import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CommissionRule, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { CommissionRuleBodyDto, CommissionRuleQueryDto } from './dto/commission-rule.dto';
import { isFallbackRule, rulesConflict } from './commission-rule-ranges';

export const COMMISSION_RULE_MESSAGES = {
  revenueRange: 'Doanh thu đến phải lớn hơn hoặc bằng doanh thu từ',
  revenueOverlap: 'Khoảng doanh thu bị chồng với một quy tắc đang áp dụng cùng loại đơn',
  fallbackDuplicate: 'Loại đơn này đã có một quy tắc mặc định (không đặt khoảng doanh thu) đang áp dụng',
  notFound: 'Không tìm thấy quy tắc hoa hồng',
};

@Injectable()
export class CommissionRulesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CommissionRuleQueryDto) {
    const rows = await this.prisma.commissionRule.findMany({
      where: { productType: query.productType, isActive: query.isActive === undefined ? undefined : query.isActive === 'true' },
      orderBy: [{ productType: 'asc' }, { minRevenue: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((row) => this.toResponse(row));
  }

  async create(dto: CommissionRuleBodyDto) {
    await this.validate(dto);
    const row = await this.prisma.commissionRule.create({ data: this.data(dto) });
    return this.toResponse(row);
  }

  async update(id: string, dto: CommissionRuleBodyDto) {
    const existing = await this.prisma.commissionRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(COMMISSION_RULE_MESSAGES.notFound);
    await this.validate(dto, id);
    const row = await this.prisma.commissionRule.update({ where: { id }, data: this.data(dto) });
    return this.toResponse(row);
  }

  async setActive(id: string, isActive: boolean) {
    const existing = await this.prisma.commissionRule.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(COMMISSION_RULE_MESSAGES.notFound);
    if (isActive) await this.validate({ ...existing, isActive: true, ratePercent: Number(existing.ratePercent), minRevenue: existing.minRevenue == null ? null : Number(existing.minRevenue), maxRevenue: existing.maxRevenue == null ? null : Number(existing.maxRevenue) } as CommissionRuleBodyDto, id);
    const row = await this.prisma.commissionRule.update({ where: { id }, data: { isActive } });
    return this.toResponse(row);
  }

  private async validate(dto: CommissionRuleBodyDto, excludeId?: string) {
    const min = dto.minRevenue ?? 0;
    const max = dto.maxRevenue ?? Infinity;
    if (max < min) throw new BadRequestException(COMMISSION_RULE_MESSAGES.revenueRange);
    // isActive defaults to true, so only an explicit false skips the overlap check.
    if (dto.isActive === false) return;
    const active = await this.prisma.commissionRule.findMany({ where: { isActive: true, productType: dto.productType ?? null, ...(excludeId ? { id: { not: excludeId } } : {}) } });
    const conflict = active.find((rule) => rulesConflict(dto, rule));
    if (conflict) throw new ConflictException(isFallbackRule(dto) ? COMMISSION_RULE_MESSAGES.fallbackDuplicate : COMMISSION_RULE_MESSAGES.revenueOverlap);
  }

  private data(dto: CommissionRuleBodyDto): Prisma.CommissionRuleUncheckedCreateInput {
    return { name: dto.name.trim(), productType: dto.productType ?? null, basis: dto.basis, milestoneType: dto.milestoneType, ratePercent: dto.ratePercent, minRevenue: dto.minRevenue ?? null, maxRevenue: dto.maxRevenue ?? null, isActive: dto.isActive ?? true };
  }

  private toResponse(row: CommissionRule) {
    return { ...row, ratePercent: Number(row.ratePercent), minRevenue: row.minRevenue == null ? null : Number(row.minRevenue), maxRevenue: row.maxRevenue == null ? null : Number(row.maxRevenue) };
  }
}
