import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { RequestUser, userPermissions } from '../auth/data-scope';

/** Receipts and payments can name the one person who must approve them (TourKit "Người duyệt"). */
export type FinanceApproverKind = 'receipt' | 'payment';

type Db = Prisma.TransactionClient | PrismaClient;

const approvePermission = (kind: FinanceApproverKind) => `finance.${kind}.approve`;

function activeApproverWhere(kind: FinanceApproverKind): Prisma.UserWhereInput {
  return {
    status: 'ACTIVE',
    roles: {
      some: {
        role: {
          status: 'ACTIVE',
          permissions: { some: { permission: { in: ['*', approvePermission(kind)] } } },
        },
      },
    },
  };
}

/** Active users who hold the approve permission for this kind of voucher. */
export function listFinanceApprovers(db: Db, kind: FinanceApproverKind) {
  return db.user.findMany({
    where: activeApproverWhere(kind),
    select: { id: true, name: true, branch: true, department: true },
    orderBy: [{ name: 'asc' }],
    take: 500,
  });
}

/** Validate an approver chosen on create/update. Empty clears it. */
export async function resolveFinanceApprover(db: Db, kind: FinanceApproverKind, approverId: unknown): Promise<string | null> {
  const id = typeof approverId === 'string' ? approverId.trim() : '';
  if (!id) return null;
  const found = await db.user.findFirst({ where: { id, ...activeApproverWhere(kind) }, select: { id: true } });
  if (!found) throw new BadRequestException('Người duyệt không tồn tại, đã nghỉ hoặc không có quyền duyệt chứng từ này');
  return found.id;
}

/** Only the named approver (or a full admin) may approve or reject a voucher that has one. */
export function assertFinanceApprover(doc: { approverId?: string | null }, user: RequestUser | undefined, label: string) {
  if (!doc.approverId || !user) return;
  if (doc.approverId === user.id || userPermissions(user).has('*')) return;
  throw new ForbiddenException(`${label} đã chỉ định người duyệt khác, bạn không thể duyệt hoặc từ chối.`);
}

/** `approverId=me` in list filters means the signed-in user. */
export function withApproverQuery(query: Record<string, string>, user?: RequestUser): Record<string, string> {
  if (query.approverId !== 'me') return query;
  return { ...query, approverId: user?.id ?? '__none__' };
}

/**
 * TourKit "tự động duyệt": when the company turns it on, a receipt created from an order screen is approved at once,
 * unless the user named an approver (then that person still approves) or the receipt is not fully tied to orders.
 */
export async function shouldAutoApproveOrderReceipt(
  db: Db,
  receipt: { fromOrder: boolean; approverId: string | null; orders: Array<{ orderId?: string | null }> },
) {
  if (!receipt.fromOrder || receipt.approverId || !receipt.orders.length) return false;
  if (receipt.orders.some((line) => !line.orderId)) return false;
  const company = await db.companySetting.findUnique({ where: { id: 'default' }, select: { autoApproveOrderReceipts: true } });
  return Boolean(company?.autoApproveOrderReceipts);
}
