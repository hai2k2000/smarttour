import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser, userPermissions } from '../auth/data-scope';

export type FinanceVoucherKind = 'RECEIPT' | 'PAYMENT';
export const FINANCE_VOUCHER_COMMENT_MAX = 4000;

/**
 * Discussion on a receipt or payment voucher (TourKit: trao đổi trên phiếu thu/chi).
 * Anyone who can see the voucher can read and add comments; the author or an approver can delete one.
 */
@Injectable()
export class FinanceVoucherCommentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(kind: FinanceVoucherKind, voucherId: string, user?: RequestUser) {
    await this.assertVisible(kind, voucherId, user);
    const rows = await this.prisma.financeVoucherComment.findMany({ where: { voucherKind: kind, voucherId }, orderBy: { createdAt: 'asc' }, take: 500 });
    return rows.map((row) => ({ ...row, canDelete: this.canDelete(kind, row, user) }));
  }

  async add(kind: FinanceVoucherKind, voucherId: string, dto: { content?: string }, user?: RequestUser) {
    await this.assertVisible(kind, voucherId, user);
    const content = (dto.content ?? '').trim();
    if (!content) throw new BadRequestException('Nội dung trao đổi không được để trống.');
    if (content.length > FINANCE_VOUCHER_COMMENT_MAX) throw new BadRequestException(`Nội dung tối đa ${FINANCE_VOUCHER_COMMENT_MAX} ký tự.`);
    const author = user?.name || user?.email || user?.username || 'Hệ thống';
    const row = await this.prisma.financeVoucherComment.create({ data: { voucherKind: kind, voucherId, content, createdById: user?.id ?? null, createdBy: author } });
    return { ...row, canDelete: true };
  }

  async remove(kind: FinanceVoucherKind, voucherId: string, commentId: string, user?: RequestUser) {
    await this.assertVisible(kind, voucherId, user);
    const row = await this.prisma.financeVoucherComment.findFirst({ where: { id: commentId, voucherKind: kind, voucherId } });
    if (!row) throw new NotFoundException('Không tìm thấy nội dung trao đổi.');
    if (!this.canDelete(kind, row, user)) throw new ForbiddenException('Chỉ người viết hoặc người duyệt phiếu được xóa.');
    await this.prisma.financeVoucherComment.delete({ where: { id: commentId } });
    return { ok: true };
  }

  /** Same branch/department scope as opening the voucher itself. */
  private async assertVisible(kind: FinanceVoucherKind, id: string, user?: RequestUser) {
    const where = branchDepartmentScopeWhere({ id, deletedAt: null }, user);
    const found = kind === 'RECEIPT'
      ? await this.prisma.financeReceipt.findFirst({ where, select: { id: true } })
      : await this.prisma.financePayment.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException(kind === 'RECEIPT' ? 'Không tìm thấy phiếu thu' : 'Không tìm thấy phiếu chi');
  }

  private canDelete(kind: FinanceVoucherKind, row: { createdById: string | null }, user?: RequestUser) {
    if (!user) return false;
    const permissions = userPermissions(user);
    return row.createdById === user.id || permissions.has('*') || permissions.has(kind === 'RECEIPT' ? 'finance.receipt.approve' : 'finance.payment.approve');
  }
}
