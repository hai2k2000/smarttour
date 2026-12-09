import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FinanceApprovalStatus, OrderHoldGroupStatus, OrderStatus, OrderType, Prisma } from '@prisma/client';
import { nextOrderCode } from './order-codes';
import { orderBucketWhere, orderListSummary } from './order-list-buckets';
import { PrismaService } from '../../database/prisma.service';
import { applyWriteDataScope, branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';
import { containsSearch, normalizeListSearch } from '../list-search';
import { BookingApprovalDto, BulkDeparturesDto, BulkPublicPriceDto, CreateOrderDto, DEFAULT_ORDERS_TAKE, ListOrdersQueryDto, MAX_ORDERS_TAKE, SendOrderEmailDto, SendOrderGroupEmailDto, UnlockOrderDto, UpdateOrderDto } from './dto/order.dto';
import { OrderAllotmentService } from './order-allotment-sync';
import { calculateOrderTotals } from './order-calculator';
import { OrderChildrenSyncService } from './order-children-sync';
import { OrderCustomerSnapshotService } from './order-customer-snapshot';
import { assertSeatCapacity, mergeOrderDateInput, mergeOrderTotalsInput, NEW_ORDER_STATUSES, orderStatusForAllotment, ScopedOrderDto, shouldResyncHotelAllotments, toOrderCopyDto, toOrderData, validateOrderDates } from './order-data-mapper';
import { getHotelBookingOrderDocument } from './order-document';
import { getOrderTourDocuments } from './order-tour-documents';
import { listOrderEmails, sendOrderEmail, sendOrderGroupEmail } from './order-emails';
import { bulkPublicPrice, bulkDepartureDates, departureCode, shiftedDepartureDates } from './order-bulk-departures';
import { MailService } from '../mail/mail.service';
import { listHotelServiceOptions } from './order-hotel-service-options';
import { OrderLifecycleService } from './order-lifecycle';
import { assertHotelOrderSupplierServiceLinks } from './order-supplier-service-links';
import { listOrderGuideOptions, syncOrderGuideSchedules } from './order-guide-schedule-sync';
import { assertMemberGroups, changeHoldGroupStatus, createHoldGroup, expireHoldGroups, holdGroupRevenue, HoldGroupInput, recalcOrderFromHoldGroups, rehold, summarizeHoldGroups, transferHoldGroup, updateHoldGroup } from './order-hold-groups';
import { assertOrderSupplierServiceLinks, listOrderCustomerOptions, listOrderServiceOptions } from './order-service-links';
import { ensureOrderTour, syncOrderTour } from './order-tour-sync';

export const ORDER_TYPES: Record<string, OrderType> = {
  fit: 'FIT_TOUR',
  'fit-tours': 'FIT_TOUR',
  git: 'GIT_COMBO',
  combos: 'GIT_COMBO',
  'git-combos': 'GIT_COMBO',
  landtour: 'LANDTOUR',
  landtours: 'LANDTOUR',
  hotels: 'HOTEL_BOOKING',
  'hotel-bookings': 'HOTEL_BOOKING',
  services: 'SINGLE_SERVICE',
  'single-services': 'SINGLE_SERVICE',
  flights: 'FLIGHT_ORDER',
  'flight-orders': 'FLIGHT_ORDER',
  'group-flights': 'GROUP_FLIGHT',
  visas: 'VISA_ORDER',
  'visa-orders': 'VISA_ORDER',
};

@Injectable()
export class OrdersService {
  private readonly lifecycle: OrderLifecycleService;
  private readonly children: OrderChildrenSyncService;
  private readonly allotments: OrderAllotmentService;
  private readonly customerSnapshot: OrderCustomerSnapshotService;

  constructor(
    private readonly prisma: PrismaService,
    lifecycle?: OrderLifecycleService,
    children?: OrderChildrenSyncService,
    allotments?: OrderAllotmentService,
    customerSnapshot?: OrderCustomerSnapshotService,
    mail?: MailService,
  ) {
    this.mail = mail ?? new MailService();
    this.allotments = allotments ?? new OrderAllotmentService();
    this.lifecycle = lifecycle ?? new OrderLifecycleService(this.allotments);
    this.children = children ?? new OrderChildrenSyncService();
    this.customerSnapshot = customerSnapshot ?? new OrderCustomerSnapshotService();
  }

  private listSelect() {
    return {
      id: true,
      type: true,
      salesChannel: true,
      status: true,
      paymentStatus: true,
      costStatus: true,
      systemCode: true,
      tourCode: true,
      name: true,
      customerId: true,
      customerName: true,
      customerPhone: true,
      customerEmail: true,
      startDate: true,
      endDate: true,
      seatTotal: true,
      seatHeld: true,
      seatSold: true,
      totalRevenue: true,
      paidAmount: true,
      remainingRevenue: true,
      totalCost: true,
      paidCost: true,
      remainingCost: true,
      profit: true,
      branch: true,
      department: true,
      operatorOwner: true,
      bookingDate: true,
      holdCode: true,
      ticketType: true,
      ticketStatus: true,
      hotelStage: true,
      bookingApprovalStatus: true,
      visaStatus: true,
      visaCountry: true,
      visaType: true,
      visaSubmittedAt: true,
      visaProcessingDays: true,
      visaReturnDate: true,
      airline: true,
      depositAmount: true,
      depositDeadline: true,
      nameDeadline: true,
      ticketDeadline: true,
      updatedAt: true,
      _count: { select: { members: true, salesItems: true, operationItems: true, allotmentLocks: true } },
    } satisfies Prisma.OrderSelect;
  }

  list(typePath: string, queryOrSearch?: string | ListOrdersQueryDto, user?: RequestUser) {
    const query = typeof queryOrSearch === 'string' ? { search: queryOrSearch } : (queryOrSearch ?? {});
    const where = this.listWhere(typePath, query, user);
    return this.prisma.order.findMany({
      where: { AND: [where, orderBucketWhere((query as ListOrdersQueryDto).bucket)] },
      select: this.listSelect(),
      orderBy: [{ updatedAt: 'desc' }, { systemCode: 'asc' }],
      take: this.listTake(query.take),
    });
  }

  /** Tab counts for the list (same type, search and data scope; ignores the selected tab). */
  listSummary(typePath: string, query: ListOrdersQueryDto = {}, user?: RequestUser) {
    return orderListSummary(this.prisma, this.listWhere(typePath, query, user));
  }

  private listWhere(typePath: string, query: Pick<ListOrdersQueryDto, 'search' | 'visaStatus' | 'ticketStatus'>, user?: RequestUser): Prisma.OrderWhereInput {
    const type = this.resolveType(typePath);
    const searchText = normalizeListSearch(query.search);
    const where: Prisma.OrderWhereInput = {
      type,
      deletedAt: null,
      ...(query.visaStatus ? { visaStatus: query.visaStatus } : {}),
      ...(query.ticketStatus ? { ticketStatus: query.ticketStatus } : {}),
      ...(searchText
        ? {
            OR: [
              { systemCode: containsSearch(searchText) },
              { tourCode: containsSearch(searchText) },
              { name: containsSearch(searchText) },
              { customerName: containsSearch(searchText) },
              { customerPhone: containsSearch(searchText) },
            ],
          }
        : {}),
    };
    return branchDepartmentScopeWhere(where, user);
  }

  hotelServiceOptions() {
    return listHotelServiceOptions(this.prisma);
  }

  serviceOptions() {
    return listOrderServiceOptions(this.prisma);
  }

  guideOptions() {
    return listOrderGuideOptions(this.prisma);
  }

  customerOptions(search: string | undefined, user?: RequestUser) {
    return listOrderCustomerOptions(this.prisma, search, user);
  }

  document(typePath: string, id: string, user?: RequestUser) {
    const type = this.resolveType(typePath);
    return getHotelBookingOrderDocument(this.prisma, type, id, user);
  }

  tourDocuments(typePath: string, id: string, user?: RequestUser) {
    return getOrderTourDocuments(this.prisma, this.resolveType(typePath), id, user);
  }

  private readonly mail: MailService;

  emails(typePath: string, id: string, user?: RequestUser) {
    return listOrderEmails(this.prisma, this.mail, this.resolveType(typePath), id, user);
  }

  sendGroupEmail(typePath: string, id: string, dto: SendOrderGroupEmailDto, user?: RequestUser) {
    return sendOrderGroupEmail(this.prisma, this.mail, this.resolveType(typePath), id, dto, user);
  }

  sendEmail(typePath: string, id: string, dto: SendOrderEmailDto, user?: RequestUser) {
    return sendOrderEmail(this.prisma, this.mail, this.resolveType(typePath), id, dto, user);
  }

  async detail(typePath: string, id: string, user?: RequestUser) {
    if (this.resolveType(typePath) === 'FIT_TOUR') await this.refreshExpiredHoldGroups(id);
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere({ id, type: this.resolveType(typePath), deletedAt: null }, user),
      include: this.detailInclude(),
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  private async loadForEdit(typePath: string, id: string, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere({ id, type: this.resolveType(typePath), deletedAt: null }, user),
      include: this.editInclude(),
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  private async loadForCopy(typePath: string, id: string, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere({ id, type: this.resolveType(typePath), deletedAt: null }, user),
      include: this.copyInclude(),
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  private listTake(value?: number) {
    if (value === undefined || value === null) return DEFAULT_ORDERS_TAKE;
    if (!Number.isFinite(value)) return DEFAULT_ORDERS_TAKE;
    return Math.min(Math.max(1, Math.trunc(value)), MAX_ORDERS_TAKE);
  }

  async create(typePath: string, dto: CreateOrderDto, user?: RequestUser) {
    const type = this.resolveType(typePath);
    const scopedDto = applyWriteDataScope(dto as ScopedOrderDto, user) as ScopedOrderDto;
    if (scopedDto.status === 'SETTLED') throw new BadRequestException('Order settlement must use the settle action endpoint');
    if (scopedDto.status != null && !NEW_ORDER_STATUSES.includes(scopedDto.status)) {
      throw new BadRequestException('Đơn mới chỉ được ở trạng thái Nháp hoặc Sắp chạy');
    }
    validateOrderDates(scopedDto);
    assertSeatCapacity(scopedDto);
    try {
      return await this.prisma.$transaction((tx) => this.createWithin(tx, type, scopedDto, user));
    } catch (error) {
      this.handleUniqueCodeError(error);
    }
  }

  /** Create an order inside a caller's transaction (used by quote conversion). Unique code errors are left to the caller. */
  async createInTransaction(tx: Prisma.TransactionClient, typePath: string, dto: CreateOrderDto, user?: RequestUser) {
    const type = this.resolveType(typePath);
    const scopedDto = applyWriteDataScope(dto as ScopedOrderDto, user) as ScopedOrderDto;
    if (scopedDto.status != null && !NEW_ORDER_STATUSES.includes(scopedDto.status)) {
      throw new BadRequestException('Đơn mới chỉ được ở trạng thái Nháp hoặc Sắp chạy');
    }
    validateOrderDates(scopedDto);
    assertSeatCapacity(scopedDto);
    return this.createWithin(tx, type, scopedDto, user);
  }

  private async createWithin(tx: Prisma.TransactionClient, type: OrderType, scopedDto: ScopedOrderDto, user?: RequestUser) {
    assertMemberGroups(scopedDto.members, []);
    const orderDto = (await this.customerSnapshot.withSnapshot(tx, scopedDto, user)) as ScopedOrderDto;
    // Blank code on a new order: generate it from the order code pattern of this type.
    if (!orderDto.systemCode?.trim()) orderDto.systemCode = await nextOrderCode(tx, type, orderDto.startDate);
    await assertHotelOrderSupplierServiceLinks(tx, type, orderDto);
    await assertOrderSupplierServiceLinks(tx, type, orderDto);
    // A new order has collected and paid nothing until finance approves receipts/payments.
    const totals = calculateOrderTotals({ ...orderDto, paidAmount: 0, paidCost: 0 });
    const order = await tx.order.create({
      data: {
        type,
        ...toOrderData(orderDto),
        ...(type === 'VISA_ORDER' && orderDto.visaStatus === undefined ? { visaStatus: 'NEW' } : {}),
        ...((type === 'FLIGHT_ORDER' || type === 'GROUP_FLIGHT') && orderDto.ticketStatus === undefined ? { ticketStatus: 'HOLDING' } : {}),
        // A new hotel booking only counts in reports once someone with order.booking.approve approves it.
        ...(type === 'HOTEL_BOOKING' ? { bookingApprovalStatus: 'PENDING', hotelStage: orderDto.hotelStage ?? 'QUOTA_HOLD' } : { hotelStage: null }),
        ...totals,
      } as Prisma.OrderCreateInput,
    });
    await ensureOrderTour(tx, order, user?.id);
    await this.children.create(tx, order.id, orderDto);
    if (orderDto.guides?.some((guide) => guide.guideId)) await syncOrderGuideSchedules(tx, order.id);
    if (type === 'HOTEL_BOOKING') await this.allotments.alignAutoLocksForStatus(tx, order.id, orderDto.status ?? 'UPCOMING', 'CREATE');
    await tx.orderLog.create({ data: { orderId: order.id, action: 'CREATE', newValue: this.logPayload(orderDto, totals) } });
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: this.editInclude() });
  }

  async update(typePath: string, id: string, dto: UpdateOrderDto, user?: RequestUser) {
    const scopedDto = applyWriteDataScope(dto as ScopedOrderDto, user) as ScopedOrderDto;
    if (scopedDto.status !== undefined) throw new BadRequestException('Order status must be changed through the status action endpoint');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await this.lockOrderForWrite(tx, typePath, id, user);
        this.lifecycle.assertEditable(current);
        if (current.holdGroups.length && await expireHoldGroups(tx, id)) {
          current.holdGroups = await tx.orderHoldGroup.findMany({ where: { orderId: id }, include: { customer: { select: { id: true, fullName: true, phone: true } } }, orderBy: { createdAt: 'asc' } });
        }
        validateOrderDates(mergeOrderDateInput(current, scopedDto));
        assertMemberGroups(scopedDto.members, current.holdGroups.map((group) => group.id));
        if (current.holdGroups.length) {
          // Seats held/sold come from hold groups once a FIT departure has any; the form cannot overwrite them.
          const seats = summarizeHoldGroups(current.holdGroups);
          scopedDto.seatHeld = seats.seatHeld;
          scopedDto.seatSold = seats.seatSold;
        }
        assertSeatCapacity(current, scopedDto);
        const orderDto = (await this.customerSnapshot.withSnapshot(tx, scopedDto, user)) as ScopedOrderDto;
        await assertHotelOrderSupplierServiceLinks(tx, current.type, orderDto, current);
        await assertOrderSupplierServiceLinks(tx, current.type, orderDto, current);
        const hotelNeedsAllotmentResync = current.type === 'HOTEL_BOOKING' && shouldResyncHotelAllotments(orderDto);
        if (hotelNeedsAllotmentResync) await this.allotments.releaseAutoLocks(tx, id, 'UPDATE_RELEASE');

        const totalsInput = mergeOrderTotalsInput(current, orderDto);
        const totals = calculateOrderTotals(totalsInput, holdGroupRevenue(current.holdGroups));
        // Approval covers the booking's numbers: changing revenue or cost of an approved hotel booking sends it back for approval.
        const reapprove = current.type === 'HOTEL_BOOKING' && current.bookingApprovalStatus === 'APPROVED'
          && (!new Prisma.Decimal(totals.totalRevenue).equals(current.totalRevenue) || !new Prisma.Decimal(totals.totalCost).equals(current.totalCost));
        const updatedOrder = await tx.order.update({
          where: { id },
          data: {
            ...toOrderData(orderDto),
            ...(current.type === 'HOTEL_BOOKING' ? {} : { hotelStage: null }),
            ...(reapprove ? { bookingApprovalStatus: 'PENDING', bookingApprovedBy: null, bookingApprovedAt: null } : {}),
            ...(orderDto.status === 'SETTLED' ? { settledAt: new Date() } : {}),
            ...totals,
          } as Prisma.OrderUpdateInput,
        });
        if (reapprove) await tx.orderLog.create({ data: { orderId: id, userId: user?.id, action: 'BOOKING_APPROVAL', oldValue: { status: 'APPROVED' }, newValue: { status: 'PENDING', reason: 'Đổi doanh thu/chi phí sau khi duyệt' } } });
        await syncOrderTour(tx, updatedOrder);
        await this.children.sync(tx, id, orderDto);
        if (orderDto.guides || orderDto.startDate !== undefined || orderDto.endDate !== undefined) {
          await syncOrderGuideSchedules(tx, id, current.guides.map((guide) => guide.guideId));
        }
        if (hotelNeedsAllotmentResync) await this.allotments.alignAutoLocksForStatus(tx, id, orderStatusForAllotment(current.status, orderDto), 'UPDATE');
        if (orderDto.ticketStatus !== undefined && orderDto.ticketStatus !== current.ticketStatus) {
          await tx.orderLog.create({ data: { orderId: id, action: 'TICKET_STATUS', oldValue: { ticketStatus: current.ticketStatus }, newValue: { ticketStatus: orderDto.ticketStatus } } });
        }
        if (orderDto.visaStatus !== undefined && orderDto.visaStatus !== current.visaStatus) {
          await tx.orderLog.create({ data: { orderId: id, action: 'VISA_STATUS', oldValue: { visaStatus: current.visaStatus }, newValue: { visaStatus: orderDto.visaStatus } } });
        }
        await tx.orderLog.create({
          data: {
            orderId: id,
            action: 'UPDATE',
            oldValue: this.orderStateSummary(current),
            newValue: this.logPayload(orderDto, totals),
          },
        });
        return tx.order.findUniqueOrThrow({ where: { id }, include: this.editInclude() });
      });
    } catch (error) {
      this.handleUniqueCodeError(error);
    }
  }

  /** Expire stale HOLDING groups of a FIT departure and free their seats (lazy, on read). */
  private async refreshExpiredHoldGroups(orderId: string) {
    const stale = await this.prisma.orderHoldGroup.count({ where: { orderId, status: 'HOLDING', holdUntil: { lt: new Date() } } });
    if (!stale) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      await recalcOrderFromHoldGroups(tx, orderId);
    });
  }

  private async withHoldGroupOrder<T>(typePath: string, id: string, user: RequestUser | undefined, run: (ctx: Parameters<typeof createHoldGroup>[0]) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      this.lifecycle.assertEditable(order);
      await run({
        tx,
        order,
        actor: user?.username || user?.email || user?.id || 'system',
        customerWhere: (where) => branchDepartmentScopeWhere<Prisma.CustomerWhereInput>(where, user),
      });
      return tx.order.findUniqueOrThrow({ where: { id }, include: this.editInclude() });
    });
  }

  createHoldGroup(typePath: string, id: string, dto: HoldGroupInput, user?: RequestUser) {
    return this.withHoldGroupOrder(typePath, id, user, (ctx) => createHoldGroup(ctx, dto));
  }

  updateHoldGroup(typePath: string, id: string, groupId: string, dto: HoldGroupInput, user?: RequestUser) {
    return this.withHoldGroupOrder(typePath, id, user, (ctx) => updateHoldGroup(ctx, groupId, dto));
  }

  changeHoldGroupStatus(typePath: string, id: string, groupId: string, status: OrderHoldGroupStatus, reason: string | undefined, holdUntil: string | undefined, user?: RequestUser) {
    return this.withHoldGroupOrder(typePath, id, user, (ctx) => (
      status === 'HOLDING' && holdUntil ? rehold(ctx, groupId, holdUntil) : changeHoldGroupStatus(ctx, groupId, status, reason)
    ));
  }

  /** Moves a hold group to another FIT departure; both orders are locked in id order to avoid deadlocks. */
  transferHoldGroup(typePath: string, id: string, groupId: string, targetOrderId: string, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      for (const orderId of [id, targetOrderId].sort()) {
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
      }
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      this.lifecycle.assertEditable(order);
      const target = await this.lockOrderForWrite(tx, typePath, targetOrderId, user);
      this.lifecycle.assertEditable(target);
      const result = await transferHoldGroup(
        { tx, order, actor: user?.username || user?.email || user?.id || 'system', customerWhere: (where) => branchDepartmentScopeWhere<Prisma.CustomerWhereInput>(where, user) },
        groupId,
        target,
      );
      const updated = await tx.order.findUniqueOrThrow({ where: { id }, include: this.editInclude() });
      return { ...updated, transfer: { ...result, targetOrderId: target.id, targetSystemCode: target.systemCode } };
    });
  }

  async remove(typePath: string, id: string, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      this.lifecycle.assertNotSettled(order, 'deleted');
      const financeWhere = { deletedAt: null, approvalStatus: { notIn: ['REJECTED', 'CANCELLED'] as FinanceApprovalStatus[] } };
      const [receipt, payment, invoice] = await Promise.all([
        tx.financeReceipt.findFirst({ where: { ...financeWhere, orders: { some: { orderId: id } } }, select: { id: true } }),
        tx.financePayment.findFirst({ where: { ...financeWhere, orderId: id }, select: { id: true } }),
        tx.financeInvoice.findFirst({ where: { ...financeWhere, orderId: id }, select: { id: true } }),
      ]);
      if (receipt || payment || invoice) throw new BadRequestException('\u0110\u01a1n h\u00e0ng \u0111\u00e3 c\u00f3 phi\u1ebfu thu/chi ho\u1eb7c h\u00f3a \u0111\u01a1n, h\u00e3y h\u1ee7y ch\u1ee9ng t\u1eeb tr\u01b0\u1edbc khi x\u00f3a');
      await tx.tour.updateMany({ where: { orderId: id, deletedAt: null }, data: { deletedAt: new Date() } });
      if (order.type === 'HOTEL_BOOKING') await this.allotments.releaseAutoLocks(tx, id, 'DELETE_RELEASE');
      await tx.orderLog.create({ data: { orderId: id, action: 'DELETE', oldValue: { status: order.status } } });
      return tx.order.update({ where: { id }, data: { deletedAt: new Date() } });
    });
  }

  async updateStatus(typePath: string, id: string, status: OrderStatus, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      // Settling needs the separate order.settle permission, so it only goes through the settle endpoint.
      if (status === 'SETTLED') throw new BadRequestException('Dùng chức năng Quyết toán để chốt đơn');
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      const updated = await this.lifecycle.applyStatus(tx, order, status, this.editInclude());
      await syncOrderTour(tx, updated);
      return updated;
    });
  }

  async copy(typePath: string, id: string, user?: RequestUser) {
    const order = await this.loadForCopy(typePath, id, user);
    return this.create(typePath, toOrderCopyDto(order), user);
  }

  /**
   * TourKit "tạo tour hàng loạt": copy a FIT departure onto every chosen weekday in a date range. End date and
   * receive/close deadlines keep the template's distance from its start; members, guides and hold groups are
   * not copied. Dates whose code already exists are skipped. All departures are created in one transaction.
   */
  async bulkDepartures(typePath: string, id: string, dto: BulkDeparturesDto, user?: RequestUser) {
    if (this.resolveType(typePath) !== 'FIT_TOUR') throw new BadRequestException('Tạo tour hàng loạt chỉ dùng cho tour FIT');
    const template = await this.loadForCopy(typePath, id, user);
    const dates = bulkDepartureDates(dto.fromDate, dto.toDate, dto.weekdays);
    const base = toOrderCopyDto(template);
    const codes = dates.map((date) => departureCode(template.systemCode, date));
    const taken = new Set((await this.prisma.order.findMany({ where: { systemCode: { in: codes } }, select: { systemCode: true } })).map((row) => row.systemCode));
    const copyCosts = dto.copyCosts !== false;
    const created: { id: string; systemCode: string; startDate: string }[] = [];
    const skipped: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const [index, date] of dates.entries()) {
        const systemCode = codes[index];
        if (taken.has(systemCode) || date.getTime() === template.startDate?.getTime()) {
          skipped.push(systemCode);
          continue;
        }
        const order = await this.createInTransaction(tx, typePath, {
          ...base,
          ...shiftedDepartureDates(template, date),
          systemCode,
          name: template.name,
          publicSchedule: template.publicSchedule,
          members: [],
          guides: [],
          operationItems: copyCosts ? base.operationItems : [],
          budgetItems: copyCosts ? base.budgetItems : [],
        } as CreateOrderDto, user);
        created.push({ id: order.id, systemCode: order.systemCode, startDate: date.toISOString() });
      }
      await tx.orderLog.create({ data: { orderId: template.id, userId: user?.id, action: 'BULK_DEPARTURES', newValue: { created: created.map((row) => row.systemCode), skipped } } });
    }, { timeout: 120_000 });
    return { created, skipped };
  }

  /**
   * Change the public price of every departure of the same FIT tour (same name, and same tour code when set)
   * that starts inside the date range. Prices already agreed with customers (hold groups) are not touched.
   */
  async bulkPublicPrice(typePath: string, id: string, dto: BulkPublicPriceDto, user?: RequestUser) {
    if (this.resolveType(typePath) !== 'FIT_TOUR') throw new BadRequestException('Chỉnh giá hàng loạt chỉ dùng cho tour FIT');
    const template = await this.loadForCopy(typePath, id, user);
    const from = new Date(`${dto.fromDate.slice(0, 10)}T00:00:00.000Z`);
    const to = new Date(`${dto.toDate.slice(0, 10)}T23:59:59.999Z`);
    if (to < from) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
    const rows = await this.prisma.order.findMany({
      where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ type: 'FIT_TOUR', deletedAt: null, name: template.name, ...(template.tourCode ? { tourCode: template.tourCode } : {}), startDate: { gte: from, lte: to } }, user),
      select: { id: true, systemCode: true, startDate: true, publicPrice: true },
      orderBy: { startDate: 'asc' },
      take: 500,
    });
    const changes = rows
      .map((row) => {
        const before = row.publicPrice === null ? null : Number(row.publicPrice);
        return { id: row.id, systemCode: row.systemCode, startDate: row.startDate, before, after: bulkPublicPrice(before, dto.mode, dto.value) };
      });
    const changed = changes.filter((row) => row.after !== null && row.after !== row.before);
    const skipped = changes.filter((row) => row.after === null).map((row) => row.systemCode);
    if (!dto.dryRun && changed.length) {
      await this.prisma.$transaction(async (tx) => {
        for (const row of changed) await tx.order.update({ where: { id: row.id }, data: { publicPrice: row.after } });
        await tx.orderLog.create({ data: { orderId: template.id, userId: user?.id, action: 'BULK_PUBLIC_PRICE', newValue: { mode: dto.mode, value: dto.value, fromDate: dto.fromDate, toDate: dto.toDate, changed: changed.map((row) => ({ systemCode: row.systemCode, before: row.before, after: row.after })) } } });
      }, { timeout: 60_000 });
    }
    return { dryRun: Boolean(dto.dryRun), matched: rows.length, changed, skipped };
  }

  /** Approve, reject or reopen a hotel booking (TourKit: a booking counts in reports only once approved). */
  bookingApproval(typePath: string, id: string, dto: BookingApprovalDto, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      if (order.type !== 'HOTEL_BOOKING') throw new BadRequestException('Chỉ booking khách sạn mới cần duyệt');
      this.lifecycle.assertEditable(order);
      const reason = dto.reason?.trim() || null;
      if (dto.decision === 'REJECTED' && !reason) throw new BadRequestException('Nhập lý do từ chối booking');
      if (order.bookingApprovalStatus === dto.decision) return order;
      const actor = user?.name || user?.email || user?.id || 'system';
      await tx.order.update({
        where: { id },
        data: dto.decision === 'APPROVED'
          ? { bookingApprovalStatus: 'APPROVED', bookingApprovedBy: actor, bookingApprovedAt: new Date(), bookingRejectReason: null }
          : dto.decision === 'REJECTED'
            ? { bookingApprovalStatus: 'REJECTED', bookingApprovedBy: actor, bookingApprovedAt: new Date(), bookingRejectReason: reason }
            : { bookingApprovalStatus: 'PENDING', bookingApprovedBy: null, bookingApprovedAt: null, bookingRejectReason: null },
      });
      await tx.orderLog.create({ data: { orderId: id, userId: user?.id, action: 'BOOKING_APPROVAL', oldValue: { status: order.bookingApprovalStatus }, newValue: { status: dto.decision, reason } } });
      return tx.order.findUniqueOrThrow({ where: { id }, include: this.editInclude() });
    });
  }

  async settle(typePath: string, id: string, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      const updated = await this.lifecycle.settle(tx, order, this.editInclude());
      await syncOrderTour(tx, updated);
      return updated;
    });
  }

  async unlock(typePath: string, id: string, dto: UnlockOrderDto, user?: RequestUser) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrderForWrite(tx, typePath, id, user);
      const updated = await this.lifecycle.unlock(tx, order, dto, user?.id);
      await syncOrderTour(tx, updated);
      return updated;
    });
  }

  private async lockOrderForWrite(tx: Prisma.TransactionClient, typePath: string, id: string, user?: RequestUser) {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Order" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
    if (!locked.length) throw new NotFoundException('Kh\u00f4ng t\u00ecm th\u1ea5y \u0111\u01a1n h\u00e0ng');
    const order = await tx.order.findFirst({
      where: branchDepartmentScopeWhere({ id, type: this.resolveType(typePath), deletedAt: null }, user),
      include: this.editInclude(),
    });
    if (!order) throw new NotFoundException('Kh\u00f4ng t\u00ecm th\u1ea5y \u0111\u01a1n h\u00e0ng');
    return order;
  }

  private detailInclude() {
    return {
      customer: true,
      guides: true,
      salesItems: { include: { supplier: true, service: true }, orderBy: { sortOrder: 'asc' } },
      operationItems: { include: { supplier: true, service: true, allotmentLocks: true }, orderBy: { sortOrder: 'asc' } },
      budgetItems: { include: { supplier: true, service: true }, orderBy: { sortOrder: 'asc' } },
      allotmentLocks: { include: { allotment: true, service: true, orderOperationItem: true }, orderBy: { createdAt: 'desc' } },
      members: { orderBy: { sortOrder: 'asc' } },
      holdGroups: { include: { customer: { select: { id: true, fullName: true, phone: true } } }, orderBy: { createdAt: 'asc' } },
      itineraries: true,
      handoverItems: true,
      profitShares: { orderBy: { sortOrder: 'asc' } },
      surveyQuestions: true,
      terms: true,
      files: true,
    } satisfies Prisma.OrderInclude;
  }

  private editInclude() {
    return {
      customer: true,
      guides: true,
      salesItems: { orderBy: { sortOrder: 'asc' } },
      operationItems: { include: { allotmentLocks: true }, orderBy: { sortOrder: 'asc' } },
      budgetItems: { orderBy: { sortOrder: 'asc' } },
      allotmentLocks: { orderBy: { createdAt: 'desc' } },
      members: { orderBy: { sortOrder: 'asc' } },
      holdGroups: { include: { customer: { select: { id: true, fullName: true, phone: true } } }, orderBy: { createdAt: 'asc' } },
      itineraries: true,
      handoverItems: true,
      profitShares: { orderBy: { sortOrder: 'asc' } },
      surveyQuestions: true,
      terms: true,
      files: true,
    } satisfies Prisma.OrderInclude;
  }

  private copyInclude() {
    return {
      guides: true,
      salesItems: { orderBy: { sortOrder: 'asc' } },
      operationItems: { orderBy: { sortOrder: 'asc' } },
      budgetItems: { orderBy: { sortOrder: 'asc' } },
      members: true,
      itineraries: true,
      handoverItems: true,
      profitShares: { orderBy: { sortOrder: 'asc' } },
      surveyQuestions: true,
      terms: true,
    } satisfies Prisma.OrderInclude;
  }

  private logPayload(dto: Partial<ScopedOrderDto>, totals?: ReturnType<typeof calculateOrderTotals>) {
    const childCounts = {
      guides: dto.guides?.length,
      salesItems: dto.salesItems?.length,
      operationItems: dto.operationItems?.length,
      budgetItems: dto.budgetItems?.length,
      members: dto.members?.length,
      itineraries: dto.itineraries?.length,
      handoverItems: dto.handoverItems?.length,
      profitShares: dto.profitShares?.length,
      surveyQuestions: dto.surveyQuestions?.length,
      terms: dto.terms?.length,
    };
    const changedFields = Object.keys(dto).filter((key) => !this.omittedLogFields().has(key));
    return {
      systemCode: dto.systemCode,
      tourCode: dto.tourCode,
      name: dto.name,
      status: dto.status,
      branch: dto.branch,
      department: dto.department,
      customerId: dto.customerId,
      startDate: dto.startDate,
      endDate: dto.endDate,
      changedFields,
      childCounts: Object.fromEntries(Object.entries(childCounts).filter(([, value]) => value !== undefined)),
      ...(totals ? { totals } : {}),
    } as Prisma.InputJsonValue;
  }

  private orderStateSummary(order: {
    systemCode: string;
    status: OrderStatus;
    paymentStatus: string;
    costStatus: string;
    totalRevenue: unknown;
    paidAmount: unknown;
    totalCost: unknown;
    paidCost: unknown;
    settledAt?: Date | null;
    salesItems?: unknown[];
    operationItems?: unknown[];
    members?: unknown[];
  }) {
    return {
      systemCode: order.systemCode,
      status: order.status,
      paymentStatus: order.paymentStatus,
      costStatus: order.costStatus,
      settledAt: order.settledAt,
      totals: {
        totalRevenue: Number(order.totalRevenue),
        paidAmount: Number(order.paidAmount),
        totalCost: Number(order.totalCost),
        paidCost: Number(order.paidCost),
      },
      childCounts: {
        salesItems: order.salesItems?.length ?? 0,
        operationItems: order.operationItems?.length ?? 0,
        members: order.members?.length ?? 0,
      },
    } as Prisma.InputJsonValue;
  }

  private omittedLogFields() {
    return new Set([
      'guides',
      'salesItems',
      'operationItems',
      'budgetItems',
      'members',
      'itineraries',
      'handoverItems',
      'profitShares',
      'surveyQuestions',
      'terms',
      'customerPhone',
      'customerEmail',
      'customerAddress',
      'note',
      'handoverRequest',
      'surveyDescription',
    ]);
  }

  private resolveType(typePath: string) {
    const type = ORDER_TYPES[typePath];
    if (!type) throw new NotFoundException('Order type not found');
    return type;
  }

  private handleUniqueCodeError(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const fields = Array.isArray(error.meta?.target) ? error.meta.target.join(', ') : String(error.meta?.target || 'unique field');
      throw new ConflictException(`Order unique field already exists: ${fields}`);
    }
    throw error;
  }
}
