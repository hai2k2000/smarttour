import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { RequestUser } from '../auth/data-scope';
import { ReportsService } from './reports.service';
import { KpiCopyDto, KpiQueryDto, KpiTargetDto } from './dto/kpi.dto';

export const KPI_MESSAGES = {
  notFound: 'Không tìm thấy chỉ tiêu KPI',
  emptyName: 'Cần nhập tên nhân viên hoặc chi nhánh',
};

export const KPI_DEFAULT_REVENUE_WEIGHT = 70;

/**
 * Weighted KPI score in percent (TourKit: trọng số chỉ tiêu). Revenue counts for `revenueWeight` percent and the
 * order count for the rest. When only one of the two targets is set, the score is that target's rate.
 */
export function kpiScore(revenueRate: number | null, orderRate: number | null, revenueWeight: number) {
  if (revenueRate === null && orderRate === null) return null;
  if (revenueRate === null) return orderRate;
  if (orderRate === null) return revenueRate;
  const weight = Math.min(100, Math.max(0, revenueWeight));
  return Math.round(revenueRate * weight + orderRate * (100 - weight)) / 100;
}

@Injectable()
export class KpiService {
  constructor(private readonly prisma: PrismaService, private readonly reports: ReportsService) {}

  async progress(query: KpiQueryDto, user?: RequestUser) {
    const { from, to } = this.periodDates(query.period);
    const [targets, actuals] = await Promise.all([
      this.prisma.salesTarget.findMany({ where: { period: query.period, scope: query.scope }, orderBy: { targetName: 'asc' } }),
      this.reports.actualsByScope(query.scope, from, to, user),
    ]);
    const targetMap = new Map(targets.map((target) => [target.targetName.trim(), target]));
    const names = new Set([...targetMap.keys(), ...actuals.map((row) => row.name.trim())]);
    const rows = [...names].map((name) => {
      const target = targetMap.get(name);
      const actual = actuals.find((row) => row.name.trim() === name);
      const revenueTarget = Number(target?.revenueTarget || 0);
      const orderTarget = target?.orderTarget || 0;
      const revenue = actual?.revenue || 0;
      const orderCount = actual?.orderCount || 0;
      const revenueRate = revenueTarget ? this.rate(revenue, revenueTarget) : null;
      const orderRate = orderTarget ? this.rate(orderCount, orderTarget) : null;
      const revenueWeight = target?.revenueWeight ?? KPI_DEFAULT_REVENUE_WEIGHT;
      return { id: target?.id || null, targetName: name, revenueTarget, orderTarget, revenueWeight, note: target?.note || null, revenue, orderCount, profit: actual?.profit || 0, revenueRate, orderRate, score: kpiScore(revenueRate, orderRate, revenueWeight) };
    }).sort((a, b) => (b.revenueRate ?? -1) - (a.revenueRate ?? -1) || b.revenue - a.revenue);
    const totals = rows.reduce((total, row) => ({ revenueTarget: total.revenueTarget + row.revenueTarget, orderTarget: total.orderTarget + row.orderTarget, revenue: total.revenue + row.revenue, orderCount: total.orderCount + row.orderCount, targetedRevenue: total.targetedRevenue + (row.revenueTarget > 0 ? row.revenue : 0), targetedOrderCount: total.targetedOrderCount + (row.orderTarget > 0 ? row.orderCount : 0) }), { revenueTarget: 0, orderTarget: 0, revenue: 0, orderCount: 0, targetedRevenue: 0, targetedOrderCount: 0 });
    return { period: query.period, scope: query.scope, from, to, rows, totals: { ...totals, revenueRate: totals.revenueTarget ? this.rate(totals.targetedRevenue, totals.revenueTarget) : null, orderRate: totals.orderTarget ? this.rate(totals.targetedOrderCount, totals.orderTarget) : null } };
  }

  async upsertTarget(dto: KpiTargetDto, user?: RequestUser) {
    const targetName = dto.targetName.trim();
    if (!targetName) throw new BadRequestException(KPI_MESSAGES.emptyName);
    // An empty note clears the old one.
    const note = dto.note?.trim() || null;
    const target = await this.prisma.salesTarget.upsert({ where: { period_scope_targetName: { period: dto.period, scope: dto.scope, targetName } }, update: { revenueTarget: dto.revenueTarget, orderTarget: dto.orderTarget, ...(dto.revenueWeight !== undefined ? { revenueWeight: dto.revenueWeight } : {}), note }, create: { period: dto.period, scope: dto.scope, targetName, revenueTarget: dto.revenueTarget, orderTarget: dto.orderTarget, revenueWeight: dto.revenueWeight ?? KPI_DEFAULT_REVENUE_WEIGHT, note, createdBy: user?.name || user?.username || null } });
    return this.serialize(target);
  }

  async removeTarget(id: string) {
    const existing = await this.prisma.salesTarget.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(KPI_MESSAGES.notFound);
    return this.serialize(await this.prisma.salesTarget.delete({ where: { id } }));
  }

  async copyTargets(dto: KpiCopyDto, user?: RequestUser) {
    const targets = await this.prisma.salesTarget.findMany({ where: { period: dto.fromPeriod, scope: dto.scope } });
    // skipDuplicates keeps targets already set for the new month.
    const result = await this.prisma.salesTarget.createMany({
      data: targets.map((target) => ({
        period: dto.toPeriod,
        scope: dto.scope,
        targetName: target.targetName,
        revenueTarget: target.revenueTarget,
        orderTarget: target.orderTarget,
        revenueWeight: target.revenueWeight,
        note: target.note,
        createdBy: user?.name || user?.username || null,
      })),
      skipDuplicates: true,
    });
    return { copied: result.count };
  }

  private serialize(target: { id: string; period: string; scope: string; targetName: string; revenueTarget: Prisma.Decimal | number; orderTarget: number; revenueWeight: number; note: string | null; createdBy: string | null; createdAt: Date; updatedAt: Date }) { return { ...target, revenueTarget: Number(target.revenueTarget) }; }
  private rate(actual: number, target: number) { return Math.round((actual / target) * 1000) / 10; }
  private periodDates(period: string) { const [year, month] = period.split('-').map(Number); const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate(); return { from: `${period}-01`, to: `${period}-${String(lastDay).padStart(2, '0')}` }; }
}