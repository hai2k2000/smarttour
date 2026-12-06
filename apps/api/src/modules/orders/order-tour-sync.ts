import { Prisma, TourStatus, TourType } from '@prisma/client';

export function tourTypeForOrder(type: string): TourType {
  if (type === 'GIT_COMBO') return 'GIT';
  if (type === 'LANDTOUR') return 'LANDTOUR';
  return 'FIT';
}

function fields(order: any) {
  return {
    status: order.status as TourStatus,
    tourCode: order.tourCode || order.systemCode,
    name: order.name,
    marketGroup: order.marketGroup,
    bookingDate: order.bookingDate,
    startDate: order.startDate,
    endDate: order.endDate,
    route: order.route,
    operatorOwner: order.operatorOwner,
    branch: order.branch,
    department: order.department,
    pickupPoint: order.pickupPoint,
    dropoffPoint: order.dropoffPoint,
  };
}

async function nextSystemCode(tx: Prisma.TransactionClient, code: string) {
  let candidate = code;
  let suffix = 0;
  while (await tx.tour.findUnique({ where: { systemCode: candidate }, select: { id: true } })) candidate = `${code}-T${++suffix}`;
  return candidate;
}

export async function ensureOrderTour(tx: Prisma.TransactionClient, order: any, actor?: string | null) {
  const existing = await tx.tour.findFirst({ where: { orderId: order.id, deletedAt: null }, select: { id: true } });
  if (existing) return existing.id;
  try {
    const systemCode = await nextSystemCode(tx, order.systemCode);
    const created = await tx.tour.create({
      data: {
        ...fields(order), type: tourTypeForOrder(order.type), systemCode, orderId: order.id,
        createdBy: actor, notes: `T\u1ef1 t\u1ea1o t\u1eeb \u0111\u01a1n h\u00e0ng ${order.systemCode}`,
      }, select: { id: true },
    });
    return created.id;
  } catch (error) {
    if ((error as any)?.code === 'P2002' || (error as any)?.meta?.code === '23505' || String((error as any)?.message).includes('23505')) {
      const raced = await tx.tour.findFirst({ where: { orderId: order.id, deletedAt: null }, select: { id: true } });
      if (raced) return raced.id;
    }
    throw error;
  }
}

export async function syncOrderTour(tx: Prisma.TransactionClient, order: any) {
  const tour = await tx.tour.findFirst({ where: { orderId: order.id, deletedAt: null }, select: { id: true } });
  if (!tour) return null;
  await tx.tour.update({ where: { id: tour.id }, data: fields(order) });
  return tour.id;
}
