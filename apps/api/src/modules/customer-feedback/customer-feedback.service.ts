import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FeedbackStatus, OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';
import { BulkCustomerFeedbackDto, CreateCustomerFeedbackDto, CustomerFeedbackQueryDto, UpdateCustomerFeedbackDto } from './dto/customer-feedback.dto';
import { sameFeedbackPerson } from './feedback-person';

@Injectable()
export class CustomerFeedbackService {
  constructor(private readonly prisma: PrismaService) {}
  private orderWhere(user?: RequestUser): Prisma.OrderWhereInput { return branchDepartmentScopeWhere({ status: { not: OrderStatus.CANCELLED } }, user); }
  private where(query: CustomerFeedbackQueryDto, user?: RequestUser): Prisma.OrderFeedbackWhereInput {
    const where: Prisma.OrderFeedbackWhereInput = { order: this.orderWhere(user) };
    if (query.status) where.status = query.status;
    if (query.orderId) where.orderId = query.orderId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.scoreMax) where.score = { lte: query.scoreMax };
    if (query.careOwner) where.careOwner = { contains: query.careOwner, mode: 'insensitive' };
    if (query.search) {
      where.OR = [
        { memberName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
        { order: { systemCode: { contains: query.search, mode: 'insensitive' } } },
        { order: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    return where;
  }
  private orderSelect = { id: true, type: true, systemCode: true, name: true, startDate: true, endDate: true, customerName: true } as const;
  async list(query: CustomerFeedbackQueryDto, user?: RequestUser) {
    const where = this.where(query, user);
    const [rows, total, rated, aggregate] = await Promise.all([
      this.prisma.orderFeedback.findMany({ where, include: { order: { select: this.orderSelect } }, orderBy: { createdAt: 'desc' }, take: Math.min(500, query.take || 100) }),
      this.prisma.orderFeedback.count({ where }),
      this.prisma.orderFeedback.count({ where: { AND: [where, { status: FeedbackStatus.RATED }] } }),
      this.prisma.orderFeedback.aggregate({ where, _avg: { score: true } }),
    ]);
    return { rows, summary: { total, rated, pending: total - rated, averageScore: aggregate._avg.score || 0 } };
  }
  async byOrder(query: CustomerFeedbackQueryDto, user?: RequestUser) {
    const feedbackWhere = this.where(query, user);
    delete feedbackWhere.order;
    const orderWhere: Prisma.OrderWhereInput = {
      AND: [this.orderWhere(user), { feedbacks: { some: feedbackWhere } }],
    };
    if (query.search) orderWhere.OR = [
      { systemCode: { contains: query.search, mode: 'insensitive' } },
      { name: { contains: query.search, mode: 'insensitive' } },
    ];
    const orders = await this.prisma.order.findMany({
      where: orderWhere,
      orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(200, query.take || 100),
      select: this.orderSelect,
    });
    const ids = orders.map(order => order.id);
    const grouped = await this.prisma.orderFeedback.groupBy({
      by: ['orderId'], where: { ...feedbackWhere, orderId: { in: ids } },
      _count: { _all: true }, _avg: { score: true },
    });
    const rated = await this.prisma.orderFeedback.groupBy({
      by: ['orderId'], where: { orderId: { in: ids }, status: FeedbackStatus.RATED },
      _count: { _all: true },
    });
    const groupedMap = new Map(grouped.map(row => [row.orderId, row]));
    const ratedMap = new Map(rated.map(row => [row.orderId, row._count._all]));
    return { rows: orders.map(order => {
      const row = groupedMap.get(order.id); const count = row?._count._all || 0;
      const ratedCount = ratedMap.get(order.id) || 0;
      return { order, total: count, rated: ratedCount, pending: count - ratedCount,
        averageScore: row?._avg.score || 0 };
    }) };
  }
  private async getOrder(orderId: string, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: { AND: [{ id: orderId }, this.orderWhere(user)] }, select: { id: true, customerId: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }
  private actor(user?: RequestUser) { return user?.name || user?.email || user?.username || user?.id; }
  async create(dto: CreateCustomerFeedbackDto, user?: RequestUser) {
    const order = await this.getOrder(dto.orderId, user); const score = dto.score ?? null;
    const existing = await this.prisma.orderFeedback.findMany({ where: { orderId: order.id }, select: { phone: true, memberName: true } });
    if (existing.some(feedback => sameFeedbackPerson(feedback, dto))) throw new ConflictException('Khách này đã có phản hồi cho đơn hàng này');
    const row = await this.prisma.orderFeedback.create({
      data: { ...dto, customerId: dto.customerId ?? order.customerId, score,
        status: score === null ? FeedbackStatus.PENDING : FeedbackStatus.RATED,
        ratedAt: score === null ? null : new Date(), createdBy: this.actor(user) },
      include: { order: { select: this.orderSelect } },
    });
    await this.prisma.orderLog.create({
      data: { orderId: row.orderId, userId: user?.id, action: 'CUSTOMER_FEEDBACK',
        newValue: { feedbackId: row.id, score: row.score } },
    });
    return row;
  }
  async bulk(dto: BulkCustomerFeedbackDto, user?: RequestUser) {
    const order = await this.getOrder(dto.orderId, user);
    const existing = await this.prisma.orderFeedback.findMany({ where: { orderId: order.id }, select: { phone: true, memberName: true } });
    const accepted: typeof dto.members = [];
    for (const member of dto.members) if (!existing.some(feedback => sameFeedbackPerson(feedback, member)) && !accepted.some(previous => sameFeedbackPerson(previous, member))) accepted.push(member);
    const rows = await this.prisma.orderFeedback.createMany({
      data: accepted.map(member => ({ orderId: order.id, customerId: order.customerId, memberName: member.memberName,
        phone: member.phone, status: FeedbackStatus.PENDING, createdBy: this.actor(user) })),
    });
    await this.prisma.orderLog.create({ data: { orderId: order.id, userId: user?.id, action: 'CUSTOMER_FEEDBACK', newValue: { bulkCount: rows.count } } });
    return { count: rows.count, skipped: dto.members.length - rows.count };
  }
  async update(id: string, dto: UpdateCustomerFeedbackDto, user?: RequestUser) {
    const current = await this.prisma.orderFeedback.findFirst({ where: { id, order: this.orderWhere(user) } });
    if (!current) throw new NotFoundException('Không tìm thấy phản hồi');
    const score = dto.score === undefined ? current.score : dto.score;
    const row = await this.prisma.orderFeedback.update({ where: { id }, data: { ...dto, score,
      status: score === null ? FeedbackStatus.PENDING : FeedbackStatus.RATED,
      ratedAt: score === null ? null : score === current.score ? current.ratedAt || new Date() : new Date() } });
    if (dto.score !== undefined) await this.prisma.orderLog.create({
      data: { orderId: row.orderId, userId: user?.id, action: 'CUSTOMER_FEEDBACK',
        oldValue: { score: current.score }, newValue: { score: row.score } },
    });
    return row;
  }
  async claim(id: string, user?: RequestUser) {
    const current = await this.prisma.orderFeedback.findFirst({ where: { id, order: this.orderWhere(user) } });
    if (!current) throw new NotFoundException('Không tìm thấy phản hồi');
    return this.prisma.orderFeedback.update({ where: { id }, data: { careOwner: this.actor(user) } });
  }
  async remove(id: string, user?: RequestUser) {
    const current = await this.prisma.orderFeedback.findFirst({ where: { id, order: this.orderWhere(user) } });
    if (!current) throw new NotFoundException('Không tìm thấy phản hồi');
    return this.prisma.orderFeedback.delete({ where: { id } });
  }
}
