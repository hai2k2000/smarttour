import { Prisma } from '@prisma/client';

/** Order list tabs (TourKit: Tất cả, Sắp chạy, Đang chạy, Hoàn thành, Hủy, Chưa thu hết, Chưa chi hết). */
export const ORDER_LIST_BUCKETS = ['UPCOMING', 'RUNNING', 'COMPLETED', 'CANCELLED', 'UNPAID', 'UNPAID_COST'] as const;
export type OrderListBucket = (typeof ORDER_LIST_BUCKETS)[number];

export function orderBucketWhere(bucket?: OrderListBucket): Prisma.OrderWhereInput {
  switch (bucket) {
    case 'UPCOMING': return { status: { in: ['DRAFT', 'UPCOMING'] } };
    case 'RUNNING': return { status: 'RUNNING' };
    case 'COMPLETED': return { status: { in: ['COMPLETED', 'SETTLED'] } };
    case 'CANCELLED': return { status: 'CANCELLED' };
    case 'UNPAID': return { status: { not: 'CANCELLED' }, remainingRevenue: { gt: 0 } };
    case 'UNPAID_COST': return { status: { not: 'CANCELLED' }, remainingCost: { gt: 0 } };
    default: return {};
  }
}

export type OrderListSummary = Record<'all' | 'upcoming' | 'running' | 'completed' | 'cancelled' | 'unpaid' | 'unpaidCost', number>;

/** Counts for every tab under the same type/search/data-scope filter as the list. */
export async function orderListSummary(prisma: { order: { groupBy: Function; count: Function } }, where: Prisma.OrderWhereInput): Promise<OrderListSummary> {
  const [byStatus, unpaid, unpaidCost] = await Promise.all([
    (prisma.order.groupBy as (args: unknown) => Promise<Array<{ status: string; _count: { _all: number } }>>)({ by: ['status'], where, _count: { _all: true } }),
    (prisma.order.count as (args: unknown) => Promise<number>)({ where: { AND: [where, orderBucketWhere('UNPAID')] } }),
    (prisma.order.count as (args: unknown) => Promise<number>)({ where: { AND: [where, orderBucketWhere('UNPAID_COST')] } }),
  ]);
  const count = (...statuses: string[]) => byStatus.filter((row) => statuses.includes(row.status)).reduce((sum, row) => sum + row._count._all, 0);
  return {
    all: byStatus.reduce((sum, row) => sum + row._count._all, 0),
    upcoming: count('DRAFT', 'UPCOMING'),
    running: count('RUNNING'),
    completed: count('COMPLETED', 'SETTLED'),
    cancelled: count('CANCELLED'),
    unpaid,
    unpaidCost,
  };
}
