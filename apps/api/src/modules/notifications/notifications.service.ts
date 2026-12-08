import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser, userPermissions } from '../auth/data-scope';
import { GUIDE_DOCUMENT_ALERT_DAYS } from '../tour-guides/tour-guides.service';
import { VEHICLE_EXPIRY_ALERT_DAYS } from '../vehicles/vehicle-rules';
import { groupFlightUrgency, NotificationAlert } from './notification-alerts';

type Db = Prisma.TransactionClient | PrismaClient;

export type NewNotification = { kind: string; title: string; body?: string | null; link?: string | null };

/** Store one notification per user (duplicates removed). Used by other modules, e.g. quote comment @mentions. */
export async function notifyUsers(db: Db, userIds: string[], notification: NewNotification) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return 0;
  const result = await db.userNotification.createMany({
    data: ids.map((userId) => ({
      userId,
      kind: notification.kind,
      title: notification.title.slice(0, 300),
      body: notification.body ? notification.body.slice(0, 1000) : null,
      link: notification.link ?? null,
    })),
  });
  return result.count;
}

const OPEN_ORDER_STATUSES = ['DRAFT', 'UPCOMING', 'RUNNING'] as const;

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: RequestUser) {
    const [items, unread, alerts] = await Promise.all([
      this.prisma.userNotification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.userNotification.count({ where: { userId: user.id, readAt: null } }),
      this.alerts(user),
    ]);
    return { items, unread, alerts, alertTotal: alerts.reduce((sum, alert) => sum + alert.count, 0) };
  }

  async markRead(user: RequestUser, ids?: string[]) {
    const where: Prisma.UserNotificationWhereInput = { userId: user.id, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) };
    const result = await this.prisma.userNotification.updateMany({ where, data: { readAt: new Date() } });
    return { updated: result.count };
  }

  /** Work waiting on this user, limited to what their permissions and data scope let them see. */
  async alerts(user: RequestUser, now = new Date()): Promise<NotificationAlert[]> {
    const permissions = userPermissions(user);
    const has = (permission: string) => permissions.has('*') || permissions.has(permission);
    const alerts: NotificationAlert[] = [];
    const pending = { in: ['DRAFT', 'PENDING'] as Array<'DRAFT' | 'PENDING'> };

    if (has('finance.receipt.approve')) {
      const count = await this.prisma.financeReceipt.count({ where: { approverId: user.id, approvalStatus: pending, deletedAt: null } });
      if (count) alerts.push({ key: 'receipts', label: 'Phiếu thu chờ bạn duyệt', count, href: '/finance?tab=receipts&approverId=me', tone: 'warning' });
    }
    if (has('finance.payment.approve')) {
      const count = await this.prisma.financePayment.count({ where: { approverId: user.id, approvalStatus: pending, deletedAt: null } });
      if (count) alerts.push({ key: 'payments', label: 'Phiếu chi chờ bạn duyệt', count, href: '/finance?tab=payments&approverId=me', tone: 'warning' });
    }
    if (has('order.booking.approve')) {
      const count = await this.prisma.order.count({
        where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ type: 'HOTEL_BOOKING', bookingApprovalStatus: 'PENDING', deletedAt: null, status: { in: [...OPEN_ORDER_STATUSES] } }, user),
      });
      if (count) alerts.push({ key: 'hotel-bookings', label: 'Booking khách sạn chờ duyệt', count, href: '/orders/hotel-bookings', tone: 'info' });
    }
    if (has('order.view') || has('order.manage')) {
      const horizon = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
      const near = { lte: horizon };
      const flights = await this.prisma.order.findMany({
        where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({
          type: 'GROUP_FLIGHT',
          deletedAt: null,
          status: { in: [...OPEN_ORDER_STATUSES] },
          OR: [{ depositDeadline: near }, { nameDeadline: near }, { ticketDeadline: near }],
        }, user),
        select: { seatTotal: true, depositAmount: true, paidCost: true, depositDeadline: true, nameDeadline: true, ticketDeadline: true, ticketStatus: true, _count: { select: { members: true } } },
        take: 500,
      });
      let overdue = 0;
      let soon = 0;
      for (const order of flights) {
        const urgency = groupFlightUrgency({
          seatTotal: order.seatTotal,
          depositAmount: order.depositAmount == null ? null : Number(order.depositAmount),
          paidCost: Number(order.paidCost),
          depositDeadline: order.depositDeadline,
          nameDeadline: order.nameDeadline,
          ticketDeadline: order.ticketDeadline,
          ticketStatus: order.ticketStatus,
          named: order._count.members,
        }, now);
        if (urgency === 'overdue') overdue += 1;
        if (urgency === 'soon') soon += 1;
      }
      if (overdue) alerts.push({ key: 'group-flights-overdue', label: 'Vé đoàn quá hạn cọc / điền tên / xuất vé', count: overdue, href: '/orders/group-flights', tone: 'danger' });
      if (soon) alerts.push({ key: 'group-flights-soon', label: 'Vé đoàn đến hạn trong 3 ngày', count: soon, href: '/orders/group-flights', tone: 'warning' });
    }
    if (has('guide.manage')) {
      const limit = new Date(now.getTime() + GUIDE_DOCUMENT_ALERT_DAYS * 24 * 60 * 60 * 1000);
      const count = await this.prisma.guideProfile.count({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          OR: [{ cards: { some: { expiredDate: { lte: limit } } } }, { documents: { some: { expiredDate: { lte: limit } } } }],
        },
      });
      if (count) alerts.push({ key: 'guide-documents', label: `HDV có thẻ / hộ chiếu hết hạn trong ${GUIDE_DOCUMENT_ALERT_DAYS} ngày`, count, href: '/tour-guides', tone: 'info' });
    }
    if (has('vehicle.approve')) {
      const count = await this.prisma.vehicleSchedule.count({ where: { status: 'PENDING' } });
      if (count) alerts.push({ key: 'vehicle-requests', label: 'Yêu cầu xe chờ duyệt', count, href: '/vehicles?tab=pending', tone: 'warning' });
    }
    if (has('vehicle.manage')) {
      const limit = new Date(now.getTime() + VEHICLE_EXPIRY_ALERT_DAYS * 24 * 60 * 60 * 1000);
      const count = await this.prisma.vehicle.count({
        where: { isActive: true, OR: [{ registrationExpiry: { lte: limit } }, { insuranceExpiry: { lte: limit } }] },
      });
      if (count) alerts.push({ key: 'vehicle-documents', label: `Xe hết hạn đăng kiểm / bảo hiểm trong ${VEHICLE_EXPIRY_ALERT_DAYS} ngày`, count, href: '/vehicles?tab=fleet', tone: 'info' });
    }
    return alerts;
  }
}
