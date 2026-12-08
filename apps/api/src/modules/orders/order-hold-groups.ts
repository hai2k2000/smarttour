import { BadRequestException, NotFoundException } from '@nestjs/common';
import { OrderHoldGroupStatus, Prisma } from '@prisma/client';
import { calculateOrderTotals } from './order-calculator';
import { toOperationItemDto, toSalesItemDto } from './order-data-mapper';
import { applyOrderReceipt } from '../finance/finance-order-links';

/**
 * FIT departure hold groups (TourKit "nhóm giữ chỗ"): each customer or agency group holds or buys seats
 * on one FIT_TOUR order. The order's seatHeld / seatSold and the group part of revenue are derived here.
 */

export type HoldGroupInput = {
  code?: string;
  customerId?: string | null;
  agencyName?: string | null;
  contactName?: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  adultQty?: number;
  childQty?: number;
  infantQty?: number;
  adultPrice?: number;
  childPrice?: number;
  infantPrice?: number;
  surcharge?: number;
  discount?: number;
  depositRequired?: number;
  holdUntil?: string | null;
  depositDeadline?: string | null;
  salesOwner?: string | null;
  note?: string | null;
};

type GroupNumbers = {
  status: OrderHoldGroupStatus;
  adultQty: number;
  childQty: number;
  infantQty: number;
  amount: Prisma.Decimal | number;
  holdUntil?: Date | null;
};

/** Seats held by live (not expired) HOLDING groups, and seats sold to deposited/confirmed groups. */
export const HELD_STATUSES: OrderHoldGroupStatus[] = ['HOLDING'];
export const SOLD_STATUSES: OrderHoldGroupStatus[] = ['DEPOSITED', 'CONFIRMED'];
const ACTIVE_STATUSES: OrderHoldGroupStatus[] = [...HELD_STATUSES, ...SOLD_STATUSES];

const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const date = (value: unknown) => {
  if (value === null || value === '') return null;
  if (value === undefined) return undefined;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) throw new BadRequestException('Ngày không hợp lệ');
  return parsed;
};

export function groupPax(group: Pick<GroupNumbers, 'adultQty' | 'childQty' | 'infantQty'>) {
  return group.adultQty + group.childQty + group.infantQty;
}

export function groupAmount(input: Pick<HoldGroupInput, 'adultQty' | 'childQty' | 'infantQty' | 'adultPrice' | 'childPrice' | 'infantPrice' | 'surcharge' | 'discount'>) {
  const amount = num(input.adultQty) * num(input.adultPrice)
    + num(input.childQty) * num(input.childPrice)
    + num(input.infantQty) * num(input.infantPrice)
    + num(input.surcharge)
    - num(input.discount);
  return Math.max(0, Math.round(amount * 100) / 100);
}

/** Pure summary of groups: seats held/sold and revenue from groups that are not cancelled or expired. */
export function summarizeHoldGroups(groups: GroupNumbers[]) {
  let seatHeld = 0;
  let seatSold = 0;
  let revenue = 0;
  for (const group of groups) {
    if (HELD_STATUSES.includes(group.status)) seatHeld += groupPax(group);
    if (SOLD_STATUSES.includes(group.status)) seatSold += groupPax(group);
    if (ACTIVE_STATUSES.includes(group.status)) revenue += num(group.amount);
  }
  return { seatHeld, seatSold, revenue };
}

/** Revenue that hold groups add to an order (used by order create/update totals). */
export function holdGroupRevenue(groups: GroupNumbers[] | undefined) {
  return groups?.length ? summarizeHoldGroups(groups).revenue : 0;
}

function groupData(input: HoldGroupInput, partial: boolean) {
  const contactName = text(input.contactName);
  if (!partial && (!contactName || contactName.length < 2)) throw new BadRequestException('Nhập tên người đại diện nhóm (ít nhất 2 ký tự)');
  for (const key of ['adultQty', 'childQty', 'infantQty'] as const) {
    if (input[key] !== undefined && (!Number.isInteger(input[key]) || num(input[key]) < 0)) throw new BadRequestException('Số khách phải là số nguyên không âm');
  }
  for (const key of ['adultPrice', 'childPrice', 'infantPrice', 'surcharge', 'discount', 'depositRequired'] as const) {
    if (input[key] !== undefined && num(input[key]) < 0) throw new BadRequestException('Giá và số tiền không được âm');
  }
  const data: Prisma.OrderHoldGroupUncheckedUpdateInput = {};
  if (input.customerId !== undefined) data.customerId = text(input.customerId);
  if (input.agencyName !== undefined) data.agencyName = text(input.agencyName);
  if (contactName) data.contactName = contactName;
  if (input.contactPhone !== undefined) data.contactPhone = text(input.contactPhone);
  if (input.contactEmail !== undefined) data.contactEmail = text(input.contactEmail);
  for (const key of ['adultQty', 'childQty', 'infantQty'] as const) if (input[key] !== undefined) data[key] = num(input[key]);
  for (const key of ['adultPrice', 'childPrice', 'infantPrice', 'surcharge', 'discount', 'depositRequired'] as const) if (input[key] !== undefined) data[key] = num(input[key]);
  if (input.holdUntil !== undefined) data.holdUntil = date(input.holdUntil);
  if (input.depositDeadline !== undefined) data.depositDeadline = date(input.depositDeadline);
  if (input.salesOwner !== undefined) data.salesOwner = text(input.salesOwner);
  if (input.note !== undefined) data.note = text(input.note);
  return data;
}

async function assertCustomerInScope(tx: Prisma.TransactionClient, customerId: unknown, customerWhere: (where: Prisma.CustomerWhereInput) => Prisma.CustomerWhereInput) {
  const id = text(customerId);
  if (!id) return;
  const found = await tx.customer.findFirst({ where: customerWhere({ id, mergedIntoId: null }), select: { id: true } });
  if (!found) throw new BadRequestException('Khách hàng không tồn tại hoặc ngoài phạm vi dữ liệu');
}

async function nextGroupCode(tx: Prisma.TransactionClient, orderId: string) {
  const count = await tx.orderHoldGroup.count({ where: { orderId } });
  return `G${String(count + 1).padStart(2, '0')}`;
}

/** Mark HOLDING groups whose hold time has passed as EXPIRED (frees their seats). */
export async function expireHoldGroups(tx: Prisma.TransactionClient, orderId?: string, now = new Date()) {
  const result = await tx.orderHoldGroup.updateMany({
    where: { ...(orderId ? { orderId } : {}), status: 'HOLDING', holdUntil: { lt: now } },
    data: { status: 'EXPIRED' },
  });
  return result.count;
}

/**
 * Recompute seatHeld / seatSold and totals of an order from its groups. Throws when active groups need more
 * seats than the departure has, unless the order allows overbooking.
 */
export async function recalcOrderFromHoldGroups(tx: Prisma.TransactionClient, orderId: string) {
  await expireHoldGroups(tx, orderId);
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { holdGroups: true, salesItems: true, operationItems: true },
  });
  const summary = summarizeHoldGroups(order.holdGroups);
  if (!order.allowOverbooking && order.seatTotal > 0 && summary.seatHeld + summary.seatSold > order.seatTotal) {
    throw new BadRequestException(`Không đủ chỗ: tour có ${order.seatTotal} chỗ, các nhóm cần ${summary.seatHeld + summary.seatSold} chỗ`);
  }
  const totals = calculateOrderTotals({
    salesItems: order.salesItems.map(toSalesItemDto),
    operationItems: order.operationItems.map(toOperationItemDto),
    paidAmount: num(order.paidAmount),
    paidCost: num(order.paidCost),
  }, summary.revenue);
  return tx.order.update({ where: { id: orderId }, data: { seatHeld: summary.seatHeld, seatSold: summary.seatSold, ...totals } });
}

type OrderRef = { id: string; type: string; status: string; settledAt?: Date | null };
type Ctx = {
  tx: Prisma.TransactionClient;
  order: OrderRef;
  actor: string;
  customerWhere: (where: Prisma.CustomerWhereInput) => Prisma.CustomerWhereInput;
};

function assertFitOrder(order: OrderRef) {
  if (order.type !== 'FIT_TOUR') throw new BadRequestException('Nhóm giữ chỗ chỉ dùng cho đơn tour FIT');
}

export async function createHoldGroup({ tx, order, actor, customerWhere }: Ctx, input: HoldGroupInput) {
  assertFitOrder(order);
  await assertCustomerInScope(tx, input.customerId, customerWhere);
  const data = groupData(input, false);
  if (groupPax({ adultQty: num(input.adultQty), childQty: num(input.childQty), infantQty: num(input.infantQty) }) <= 0) {
    throw new BadRequestException('Nhóm cần ít nhất 1 khách');
  }
  const code = text(input.code) ?? await nextGroupCode(tx, order.id);
  const group = await tx.orderHoldGroup.create({
    data: {
      ...(data as Prisma.OrderHoldGroupUncheckedCreateInput),
      orderId: order.id,
      code,
      contactName: String(data.contactName),
      amount: groupAmount(input),
      status: 'HOLDING',
      createdBy: actor,
    },
  });
  await recalcOrderFromHoldGroups(tx, order.id);
  await tx.orderLog.create({ data: { orderId: order.id, action: 'HOLD_GROUP_CREATE', newValue: { groupId: group.id, code, pax: groupPax(group), amount: num(group.amount) } } });
  return group;
}

export async function updateHoldGroup({ tx, order, customerWhere }: Ctx, groupId: string, input: HoldGroupInput) {
  assertFitOrder(order);
  const current = await tx.orderHoldGroup.findFirst({ where: { id: groupId, orderId: order.id } });
  if (!current) throw new NotFoundException('Không tìm thấy nhóm giữ chỗ');
  if (current.status === 'CANCELLED' || current.status === 'EXPIRED') throw new BadRequestException('Nhóm đã hủy hoặc hết hạn, hãy tạo nhóm mới');
  await assertCustomerInScope(tx, input.customerId, customerWhere);
  const data = groupData(input, true);
  const merged = {
    adultQty: input.adultQty ?? current.adultQty,
    childQty: input.childQty ?? current.childQty,
    infantQty: input.infantQty ?? current.infantQty,
    adultPrice: input.adultPrice ?? num(current.adultPrice),
    childPrice: input.childPrice ?? num(current.childPrice),
    infantPrice: input.infantPrice ?? num(current.infantPrice),
    surcharge: input.surcharge ?? num(current.surcharge),
    discount: input.discount ?? num(current.discount),
  };
  if (groupPax(merged) <= 0) throw new BadRequestException('Nhóm cần ít nhất 1 khách');
  const group = await tx.orderHoldGroup.update({ where: { id: groupId }, data: { ...data, amount: groupAmount(merged) } });
  await recalcOrderFromHoldGroups(tx, order.id);
  return group;
}

const ALLOWED_TRANSITIONS: Record<OrderHoldGroupStatus, OrderHoldGroupStatus[]> = {
  HOLDING: ['DEPOSITED', 'CONFIRMED', 'CANCELLED'],
  DEPOSITED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['DEPOSITED', 'CANCELLED'],
  CANCELLED: [],
  EXPIRED: ['HOLDING'],
};

export async function changeHoldGroupStatus({ tx, order, actor }: Ctx, groupId: string, status: OrderHoldGroupStatus, reason?: string) {
  assertFitOrder(order);
  await expireHoldGroups(tx, order.id);
  const current = await tx.orderHoldGroup.findFirst({ where: { id: groupId, orderId: order.id } });
  if (!current) throw new NotFoundException('Không tìm thấy nhóm giữ chỗ');
  if (current.status === status) return current;
  if (!ALLOWED_TRANSITIONS[current.status].includes(status)) {
    throw new BadRequestException(`Không thể chuyển nhóm từ ${current.status} sang ${status}`);
  }
  const reopenExpired = current.status === 'EXPIRED' && status === 'HOLDING';
  if (reopenExpired && (!current.holdUntil || current.holdUntil < new Date())) {
    // Re-holding an expired group needs a new hold time, otherwise it expires again at once.
    throw new BadRequestException('Cập nhật hạn giữ chỗ mới trước khi giữ lại nhóm đã hết hạn');
  }
  const group = await tx.orderHoldGroup.update({
    where: { id: groupId },
    data: status === 'CANCELLED'
      ? { status, cancelledAt: new Date(), cancelReason: text(reason) }
      : { status },
  });
  await recalcOrderFromHoldGroups(tx, order.id);
  await tx.orderLog.create({ data: { orderId: order.id, action: 'HOLD_GROUP_STATUS', oldValue: { groupId, status: current.status }, newValue: { groupId, status, actor, reason: text(reason) } } });
  return group;
}

/** Re-holding an expired group: set a new hold time and status in one go. */
export async function rehold(ctx: Ctx, groupId: string, holdUntil: string) {
  const current = await ctx.tx.orderHoldGroup.findFirst({ where: { id: groupId, orderId: ctx.order.id } });
  if (!current) throw new NotFoundException('Không tìm thấy nhóm giữ chỗ');
  const until = date(holdUntil);
  if (!until || until < new Date()) throw new BadRequestException('Hạn giữ chỗ mới phải ở tương lai');
  await ctx.tx.orderHoldGroup.update({ where: { id: groupId }, data: { holdUntil: until } });
  return changeHoldGroupStatus(ctx, groupId, 'HOLDING');
}

/** Members can only point at groups of the same order. */
export function assertMemberGroups(members: { holdGroupId?: string | null }[] | undefined, groupIds: string[]) {
  const allowed = new Set(groupIds);
  for (const member of members ?? []) {
    const id = text(member.holdGroupId);
    if (id && !allowed.has(id)) throw new BadRequestException('Thành viên gắn với nhóm giữ chỗ không thuộc đơn này');
  }
}

/**
 * Keep hold groups in step with finance: paidAmount = approved receipt lines for the group (reversal rows
 * of cancelled receipts excluded). On approve a HOLDING group with its deposit paid becomes DEPOSITED and a
 * fully paid group becomes CONFIRMED; on cancel the group steps back when the money no longer covers it.
 */
export async function syncHoldGroupPayments(tx: Prisma.TransactionClient, groupIds: (string | null | undefined)[], mode: 'approve' | 'cancel') {
  const ids = Array.from(new Set(groupIds.filter((id): id is string => Boolean(id))));
  if (!ids.length) return;
  const orderIds = new Set<string>();
  for (const id of ids) {
    const group = await tx.orderHoldGroup.findUnique({ where: { id } });
    if (!group) continue;
    const paidRows = await tx.financeReceiptOrder.aggregate({
      where: { holdGroupId: id, receipt: { approvalStatus: 'APPROVED', reversalOfId: null, deletedAt: null } },
      _sum: { amount: true },
    });
    const paid = num(paidRows._sum.amount);
    const amount = num(group.amount);
    const depositTarget = Math.max(num(group.depositRequired), 0.01);
    let status = group.status;
    if (mode === 'approve') {
      if (status === 'HOLDING' && paid >= depositTarget) status = 'DEPOSITED';
      if (status === 'DEPOSITED' && amount > 0 && paid >= amount) status = 'CONFIRMED';
    } else {
      if (status === 'CONFIRMED' && paid < amount) status = 'DEPOSITED';
      if (status === 'DEPOSITED' && paid < depositTarget) status = 'HOLDING';
    }
    await tx.orderHoldGroup.update({ where: { id }, data: { paidAmount: paid, status } });
    if (status !== group.status) {
      await tx.orderLog.create({ data: { orderId: group.orderId, action: 'HOLD_GROUP_STATUS', oldValue: { groupId: id, status: group.status }, newValue: { groupId: id, status, paid, source: `receipt-${mode}` } } });
    }
    orderIds.add(group.orderId);
  }
  for (const orderId of orderIds) await recalcOrderFromHoldGroups(tx, orderId);
}

/** Receipt lines that name a hold group must point at a live group of that same order. */
export async function assertReceiptHoldGroups(tx: Prisma.TransactionClient, lines: { orderId?: string | null; holdGroupId?: string | null }[]) {
  const withGroup = lines.filter((line) => line.holdGroupId);
  if (!withGroup.length) return;
  const groups = await tx.orderHoldGroup.findMany({ where: { id: { in: withGroup.map((line) => String(line.holdGroupId)) } }, select: { id: true, orderId: true, status: true } });
  const byId = new Map(groups.map((group) => [group.id, group]));
  for (const line of withGroup) {
    const group = byId.get(String(line.holdGroupId));
    if (!group || group.orderId !== line.orderId) throw new BadRequestException('Nhóm giữ chỗ của dòng phiếu thu không thuộc đơn hàng đã chọn');
    if (group.status === 'CANCELLED') throw new BadRequestException('Nhóm giữ chỗ đã hủy, không thể thu tiền cho nhóm này');
  }
}

type TransferTarget = OrderRef & { systemCode: string; tourCode: string | null; name: string };

/**
 * Move a live hold group, with its members and receipt lines, to another FIT departure (TourKit "chuyển tour").
 * Approved money follows the group: the source order's paid amount drops and the target's rises. Groups with
 * receipts still waiting for approval cannot move. Fails (whole transaction) if the target lacks seats.
 */
export async function transferHoldGroup({ tx, order, actor }: Ctx, groupId: string, target: TransferTarget) {
  assertFitOrder(order);
  if (target.type !== 'FIT_TOUR') throw new BadRequestException('Chỉ chuyển được sang tour FIT khác');
  if (target.id === order.id) throw new BadRequestException('Chọn một tour khác để chuyển nhóm');
  await expireHoldGroups(tx, order.id);
  const group = await tx.orderHoldGroup.findFirst({ where: { id: groupId, orderId: order.id } });
  if (!group) throw new NotFoundException('Không tìm thấy nhóm giữ chỗ');
  if (!ACTIVE_STATUSES.includes(group.status)) throw new BadRequestException('Chỉ chuyển được nhóm đang giữ chỗ, đã cọc hoặc đã xác nhận');
  const pending = await tx.financeReceiptOrder.count({
    where: { holdGroupId: groupId, receipt: { deletedAt: null, approvalStatus: { in: ['DRAFT', 'PENDING'] } } },
  });
  if (pending) throw new BadRequestException('Nhóm còn phiếu thu chưa duyệt; duyệt hoặc hủy phiếu đó trước khi chuyển tour');

  const clash = await tx.orderHoldGroup.findFirst({ where: { orderId: target.id, code: group.code }, select: { id: true } });
  const code = clash ? await nextGroupCode(tx, target.id) : group.code;
  const paid = num(group.paidAmount);
  if (paid > 0) await applyOrderReceipt(tx, order.id, -paid);
  await tx.orderHoldGroup.update({ where: { id: groupId }, data: { orderId: target.id, code } });
  const moved = await tx.orderMember.updateMany({ where: { orderId: order.id, holdGroupId: groupId }, data: { orderId: target.id } });
  await tx.financeReceiptOrder.updateMany({
    where: { holdGroupId: groupId },
    data: { orderId: target.id, orderCode: target.systemCode, tourCode: target.tourCode, tourName: target.name },
  });
  await recalcOrderFromHoldGroups(tx, order.id);
  await recalcOrderFromHoldGroups(tx, target.id);
  if (paid > 0) await applyOrderReceipt(tx, target.id, paid);
  const detail = { groupId, fromOrderId: order.id, toOrderId: target.id, fromCode: group.code, toCode: code, members: moved.count, paid, actor };
  await tx.orderLog.create({ data: { orderId: order.id, action: 'HOLD_GROUP_TRANSFER_OUT', newValue: detail } });
  await tx.orderLog.create({ data: { orderId: target.id, action: 'HOLD_GROUP_TRANSFER_IN', newValue: detail } });
  return { code, members: moved.count, paid };
}
