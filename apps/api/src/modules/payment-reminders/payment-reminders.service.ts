import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentInstallmentStatus, Prisma } from '@prisma/client';
import { csvRows } from '../../common/csv-export';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';
import { FinanceService } from '../finance/finance.service';
import { PaymentRemindersQueryDto, CreatePaymentReminderDto, UpdatePaymentReminderDto } from './dto/payment-reminders.dto';
import { reminderDays, reminderLevel, reminderRange } from './payment-reminder-level';

type ReminderQuery = PaymentRemindersQueryDto;
type OrderRequest = { user?: RequestUser };

const activeStatuses = [PaymentInstallmentStatus.WAITING, PaymentInstallmentStatus.REMINDED];

const levelLabels: Record<string, string> = {
  SOS: 'SOS',
  LEVEL1: 'Mức 1',
  TODAY: 'Đến hạn hôm nay',
  SOON: 'Sắp đến hạn',
  ON_TIME: 'Trong hạn',
};

const statusLabels: Record<string, string> = {
  WAITING: 'Chờ thu',
  REMINDED: 'Đã nhắc',
  PAID: 'Đã thu',
  CANCELLED: 'Đã huỷ',
};

@Injectable()
export class PaymentRemindersService {
  constructor(private readonly prisma: PrismaService, private readonly finance: FinanceService) {}
  private orderWhere(user?: RequestUser): Prisma.OrderWhereInput { return branchDepartmentScopeWhere({ status: { not: OrderStatus.CANCELLED } }, user); }
  private baseWhere(query: ReminderQuery, user?: RequestUser): Prisma.OrderPaymentInstallmentWhereInput {
    const where: Prisma.OrderPaymentInstallmentWhereInput = { order: this.orderWhere(user) };

    if (query.status) where.status = query.status;

    if (query.owner) where.owner = { contains: query.owner, mode: 'insensitive' };

    if (query.search) {
      where.OR = [
        { order: { systemCode: { contains: query.search, mode: 'insensitive' } } },
        { order: { name: { contains: query.search, mode: 'insensitive' } } },
        { order: { customerName: { contains: query.search, mode: 'insensitive' } } },
        { order: { customerPhone: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    if (query.level) { where.status = { in: activeStatuses }; where.dueAt = reminderRange(query.level, new Date(), query.slaDays); }
    return where;
  }
  private summaryWhere(user?: RequestUser): Prisma.OrderPaymentInstallmentWhereInput { return { status: { in: activeStatuses }, order: this.orderWhere(user) }; }
  private include = { order: { select: { id: true, type: true, systemCode: true, name: true, customerName: true, customerPhone: true, operatorOwner: true, totalRevenue: true, paidAmount:
true, remainingRevenue: true } } } as const;
  async list(query: ReminderQuery, user?: RequestUser) {
    const now = new Date();

    const rows = await this.prisma.orderPaymentInstallment.findMany({
      where: this.baseWhere(query, user),
      include: this.include,
      orderBy: { dueAt: 'asc' },
      take: Math.min(500, Math.max(1, query.take || 100)),
    });

    const levels = ['SOS', 'LEVEL1', 'TODAY', 'SOON'];

    const summary = Object.fromEntries(await Promise.all(levels.map(async level => [
      level,
      await this.prisma.orderPaymentInstallment.count({
        where: { ...this.summaryWhere(user), dueAt: reminderRange(level as never, now, query.slaDays) },
      }),
    ])));

    return {
      rows: rows.map(row => ({
        ...row,
        level: activeStatuses.includes(row.status as typeof activeStatuses[number]) ? reminderLevel(row.dueAt, now, query.slaDays) : null,
        overdueDays: activeStatuses.includes(row.status as typeof activeStatuses[number]) ? Math.max(0, reminderDays(row.dueAt, now)) : 0,
      })),
      summary,
    };
  }

  async exportCsv(query: ReminderQuery, user?: RequestUser) {
    const data = await this.list({ ...query, take: 500 }, user);

    const headers = ['Mức', 'Mã đơn', 'Khách hàng', 'SĐT', 'Đợt', 'Số tiền', 'Hạn thu', 'Quá hạn (ngày)', 'Trạng thái', 'NV phụ trách', 'Ghi chú'];

    return csvRows(headers, data.rows.map(row => ({
      'Mức': row.level ? levelLabels[row.level] : '',
      'Mã đơn': row.order.systemCode,
      'Khách hàng': row.order.customerName,
      'SĐT': row.order.customerPhone,
      'Đợt': row.label,
      'Số tiền': row.amount,
      'Hạn thu': row.dueAt.toISOString().slice(0, 10).split('-').reverse().join('/'),
      'Quá hạn (ngày)': row.overdueDays,
      'Trạng thái': statusLabels[row.status],
      'NV phụ trách': row.owner || row.order.operatorOwner,
      'Ghi chú': row.note,
    })));
  }

  async create(dto: CreatePaymentReminderDto, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere({ id: dto.orderId, status: { not: OrderStatus.CANCELLED } }, user),
    });

    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');

    await this.assertInstallmentCap(order.id, undefined, new Prisma.Decimal(dto.amount), order.totalRevenue);

    const row = await this.prisma.orderPaymentInstallment.create({
      data: { orderId: dto.orderId, label: dto.label, amount: new Prisma.Decimal(dto.amount), dueAt: new Date(dto.dueAt), owner: dto.owner, note: dto.note, sortOrder: dto.sortOrder },
    });

    await this.prisma.orderLog.create({ data: { orderId: row.orderId, userId: user?.id, action: 'PAYMENT_INSTALLMENT', newValue: { id: row.id, status: row.status } } });

    return row;
  }

  async update(id: string, dto: UpdatePaymentReminderDto, user?: RequestUser) {
    const current = await this.prisma.orderPaymentInstallment.findFirst({ where: { id, order: this.orderWhere(user) }, include: { order: true } });

    if (!current) throw new NotFoundException('Không tìm thấy đợt thanh toán');

    const data: Prisma.OrderPaymentInstallmentUpdateInput = {};

    if (dto.label !== undefined) data.label = dto.label;

    // The drafted receipt carries the paid amount, so a PAID installment's amount is frozen.
    if (current.status === PaymentInstallmentStatus.PAID && dto.amount !== undefined && !new Prisma.Decimal(dto.amount).equals(current.amount)) {
      throw new BadRequestException('Đợt đã thu không được sửa số tiền');
    }
    if (dto.amount !== undefined) data.amount = new Prisma.Decimal(dto.amount);

    if (dto.dueAt !== undefined) data.dueAt = new Date(dto.dueAt);

    if (dto.owner !== undefined) data.owner = dto.owner;

    if (dto.note !== undefined) data.note = dto.note;

    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;

    if (dto.status !== undefined) {
      data.status = dto.status;

      if (dto.status === PaymentInstallmentStatus.REMINDED) data.remindedAt = new Date();

      if (dto.status === PaymentInstallmentStatus.PAID) data.paidAt = new Date();

      if (dto.status === PaymentInstallmentStatus.WAITING) data.paidAt = null;
    }
    const reactivated = current.status === PaymentInstallmentStatus.CANCELLED && dto.status !== undefined && dto.status !== PaymentInstallmentStatus.CANCELLED;
    if (dto.amount !== undefined || reactivated) {
      const amount = dto.amount === undefined ? current.amount : new Prisma.Decimal(dto.amount);
      await this.assertInstallmentCap(current.orderId, id, amount, current.order.totalRevenue);
    }
    const row = await this.prisma.orderPaymentInstallment.update({ where: { id }, data });

    let receipt: { id: string; receiptCode: string } | undefined;
    let receiptError: string | undefined;
    if (dto.status === PaymentInstallmentStatus.PAID && current.status !== PaymentInstallmentStatus.PAID) {
      try {
        const title = `Thu ${row.label} - đơn ${current.order.systemCode}`;
        // Reuse the receipt this installment already drafted while it is still live; otherwise draft one and link it.
        const existing = current.receiptId
          ? await this.prisma.financeReceipt.findFirst({
            where: { id: current.receiptId, deletedAt: null, approvalStatus: { notIn: ['REJECTED', 'CANCELLED'] } },
            select: { id: true, receiptCode: true },
          })
          : null;
        const created = existing ?? await this.finance.createReceipt({
          orders: [{ orderId: row.orderId, amount: row.amount }], receiptAmount: row.amount, totalAmount: row.amount,
          customerId: current.order.customerId, payerName: current.order.customerName, payerPhone: current.order.customerPhone,
          receiptName: title, reason: title, paymentDate: new Date().toISOString(),
        }, user);
        if (!existing) await this.prisma.orderPaymentInstallment.update({ where: { id }, data: { receiptId: created.id } });
        receipt = { id: created.id, receiptCode: created.receiptCode };
      } catch (error) { receiptError = error instanceof Error ? error.message : String(error); }
    }
    if (dto.status && dto.status !== current.status) {
      const newValue = { status: row.status, ...(receipt ? { receiptCode: receipt.receiptCode } : {}), ...(receiptError ? { receiptError } : {}) };
      await this.prisma.orderLog.create({ data: { orderId: row.orderId, userId: user?.id, action: 'PAYMENT_INSTALLMENT', oldValue: { status: current.status }, newValue } });
    }
    return { ...row, ...(receipt ? { receipt } : {}), ...(receiptError ? { receiptError } : {}) };
  }

  private async assertInstallmentCap(orderId: string, excludeId: string | undefined, amount: Prisma.Decimal, orderTotal: Prisma.Decimal) {
    const others = await this.prisma.orderPaymentInstallment.findMany({
      where: { orderId, status: { not: PaymentInstallmentStatus.CANCELLED }, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { amount: true },
    });
    const total = others.reduce((sum, installment) => sum.add(installment.amount), amount);
    if (!total.gt(orderTotal)) return;
    const money = (value: Prisma.Decimal) => Number(value.toFixed(2)).toLocaleString('vi-VN');
    throw new BadRequestException(`Tổng các đợt thanh toán (${money(total)}) vượt tổng giá trị đơn hàng (${money(orderTotal)})`);
  }

  async remove(id: string, user?: RequestUser) { const current = await this.prisma.orderPaymentInstallment.findFirst({ where: { id, order: this.orderWhere(user) } });
 if (!current) throw new NotFoundException('Không tìm thấy đợt thanh toán');
 return this.prisma.orderPaymentInstallment.delete({ where: { id } }); }
}
