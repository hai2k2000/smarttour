import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

/**
 * Guides picked from the guide list on an order get a BUSY slot on the guide calendar
 * (TourKit: chọn HDV trong đơn → lên Lịch điều HDV). Free-text guides (no guideId) are left alone.
 * Only this order's schedules are touched. A slot is removed only for a guide that was picked on the order
 * before this save and is gone now, so slots added by hand on the guide calendar are kept.
 */
export async function syncOrderGuideSchedules(tx: Prisma.TransactionClient, orderId: string, previousGuideIds: Array<string | null | undefined> = []) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { systemCode: true, name: true, startDate: true, endDate: true, guides: { select: { guideId: true } } },
  });
  if (!order) return;
  const wanted = [...new Set(order.guides.map((guide) => guide.guideId?.trim()).filter((id): id is string => Boolean(id)))];
  const existingGuides = wanted.length
    ? await tx.guideProfile.findMany({ where: { id: { in: wanted }, deletedAt: null }, select: { id: true } })
    : [];
  const guideIds = existingGuides.map((guide) => guide.id);
  const canSchedule = Boolean(order.startDate && order.endDate);

  const removed = [...new Set(previousGuideIds.map((id) => id?.trim()).filter((id): id is string => Boolean(id)))].filter((id) => !guideIds.includes(id));
  if (removed.length) await tx.guideSchedule.deleteMany({ where: { orderId, guideId: { in: removed } } });
  if (!canSchedule || !guideIds.length) return;

  const title = `${order.systemCode} - ${order.name}`;
  const current = await tx.guideSchedule.findMany({ where: { orderId, guideId: { in: guideIds } }, select: { id: true, guideId: true } });
  for (const guideId of guideIds) {
    const rows = current.filter((row) => row.guideId === guideId);
    if (rows.length) {
      await tx.guideSchedule.updateMany({ where: { id: { in: rows.map((row) => row.id) } }, data: { startDate: order.startDate!, endDate: order.endDate!, title } });
    } else {
      await tx.guideSchedule.create({ data: { guideId, orderId, title, startDate: order.startDate!, endDate: order.endDate!, status: 'BUSY' } });
    }
  }
}

/** Active guides for the order guide picker. */
export function listOrderGuideOptions(prisma: PrismaService) {
  return prisma.guideProfile.findMany({
    where: { deletedAt: null, status: 'ACTIVE' },
    select: { id: true, guideCode: true, fullName: true, phone: true, languages: true },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: 500,
  });
}
