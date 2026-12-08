import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, hasUnrestrictedDataScope, RequestUser, userPermissions } from '../auth/data-scope';
import { notifyUsers } from '../notifications/notifications.service';
import {
  ApproveVehicleScheduleDto,
  ListVehicleSchedulesQueryDto,
  ListVehiclesQueryDto,
  RejectVehicleScheduleDto,
  VehicleBodyDto,
  VehicleReportQueryDto,
  VehicleScheduleBodyDto,
} from './dto/vehicle.dto';
import { BLOCKING_STATUSES, findVehicleClashes, vehicleExpiry, vehicleUsageReport } from './vehicle-rules';

const DAY = 24 * 60 * 60 * 1000;
const MAX_TRIP_DAYS = 60;

const SCHEDULE_INCLUDE = {
  vehicle: { select: { id: true, plateNumber: true, name: true, seats: true } },
  order: { select: { id: true, systemCode: true, tourCode: true, type: true, name: true } },
} satisfies Prisma.VehicleScheduleInclude;

type ScheduleRow = Prisma.VehicleScheduleGetPayload<{ include: typeof SCHEDULE_INCLUDE }>;

function can(user: RequestUser | undefined, permission: string) {
  const permissions = userPermissions(user);
  return permissions.has('*') || permissions.has(permission);
}

function dateOrNull(value?: string | null) {
  return value ? new Date(value) : null;
}

/**
 * The fleet is shared by the whole company, so every trip stays visible for clash checks.
 * The linked order is only shown to people whose data scope covers that order.
 */
function schedulePayload(row: ScheduleRow, hiddenOrderIds?: Set<string>) {
  const orderHidden = Boolean(row.orderId && hiddenOrderIds?.has(row.orderId));
  return { ...row, orderId: orderHidden ? null : row.orderId, order: orderHidden ? null : row.order, orderHidden, revenue: Number(row.revenue), cost: Number(row.cost) };
}

@Injectable()
export class VehiclesService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Fleet ----------

  async list(query: ListVehiclesQueryDto = {}) {
    const state = query.state || 'active';
    const where: Prisma.VehicleWhereInput = {
      ...(state === 'all' ? {} : { isActive: state === 'active' }),
      ...(query.search
        ? {
            OR: [
              { plateNumber: { contains: query.search, mode: 'insensitive' } },
              { name: { contains: query.search, mode: 'insensitive' } },
              { driverName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.vehicle.findMany({ where, orderBy: [{ isActive: 'desc' }, { plateNumber: 'asc' }], take: 500 });
    const now = new Date();
    return rows.map((row) => ({ ...row, expiry: vehicleExpiry(row, now) }));
  }

  async create(dto: VehicleBodyDto) {
    if (!dto.plateNumber) throw new BadRequestException('Nhập biển số xe');
    if (!dto.seats) throw new BadRequestException('Nhập số chỗ');
    const plateNumber = normalizePlate(dto.plateNumber);
    await this.assertPlateFree(plateNumber);
    return this.prisma.vehicle.create({ data: { ...(this.vehicleData(dto) as Omit<Prisma.VehicleCreateInput, 'plateNumber' | 'seats'>), plateNumber, seats: dto.seats } });
  }

  async update(id: string, dto: VehicleBodyDto) {
    await this.findVehicle(id);
    const data: Prisma.VehicleUpdateInput = this.vehicleData(dto);
    if (dto.plateNumber !== undefined) {
      const plateNumber = normalizePlate(dto.plateNumber);
      if (!plateNumber) throw new BadRequestException('Nhập biển số xe');
      await this.assertPlateFree(plateNumber, id);
      data.plateNumber = plateNumber;
    }
    if (dto.seats !== undefined) data.seats = dto.seats;
    if (dto.isActive === false) {
      const upcoming = await this.prisma.vehicleSchedule.count({ where: { vehicleId: id, status: 'APPROVED', endAt: { gt: new Date() } } });
      if (upcoming) throw new BadRequestException(`Xe còn ${upcoming} chuyến đã duyệt chưa chạy xong. Hủy hoặc đổi xe cho các chuyến đó trước khi ngừng xe.`);
    }
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    return this.prisma.vehicle.update({ where: { id }, data });
  }

  private vehicleData(dto: VehicleBodyDto) {
    const data: Record<string, string | Date | null> = {};
    for (const key of ['name', 'vehicleType', 'ownership', 'ownerName', 'driverName', 'driverPhone', 'note'] as const) {
      if (dto[key] !== undefined) data[key] = dto[key] ?? null;
    }
    if (dto.registrationExpiry !== undefined) data.registrationExpiry = dateOrNull(dto.registrationExpiry);
    if (dto.insuranceExpiry !== undefined) data.insuranceExpiry = dateOrNull(dto.insuranceExpiry);
    return data as Prisma.VehicleUpdateInput;
  }

  private async assertPlateFree(plateNumber: string, exceptId?: string) {
    const clash = await this.prisma.vehicle.findUnique({ where: { plateNumber } });
    if (clash && clash.id !== exceptId) throw new ConflictException(`Biển số ${plateNumber} đã có trong kho xe`);
  }

  private async findVehicle(id: string) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id } });
    if (!vehicle) throw new NotFoundException('Không tìm thấy xe');
    return vehicle;
  }

  // ---------- Schedules ----------

  async schedules(query: ListVehicleSchedulesQueryDto = {}, user?: RequestUser) {
    const from = query.from ? new Date(query.from) : new Date(Date.now() - 7 * DAY);
    const to = query.to ? new Date(query.to) : new Date(from.getTime() + 35 * DAY);
    const where: Prisma.VehicleScheduleWhereInput = {
      ...(query.status ? { status: query.status as Prisma.EnumVehicleScheduleStatusFilter['equals'] } : {}),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      // Pending requests are listed whatever their date, so none is missed.
      ...(query.status === 'PENDING' ? {} : { startAt: { lt: to }, endAt: { gt: from } }),
    };
    const rows = await this.prisma.vehicleSchedule.findMany({ where, include: SCHEDULE_INCLUDE, orderBy: [{ startAt: 'asc' }], take: 1000 });
    const blocking = rows.filter((row) => BLOCKING_STATUSES.includes(row.status));
    const hidden = await this.hiddenOrderIds(rows, user);
    return rows.map((row) => ({
      ...schedulePayload(row, hidden),
      clashIds: row.vehicleId ? findVehicleClashes(row, blocking).map((clash) => clash.id) : [],
    }));
  }

  async createSchedule(dto: VehicleScheduleBodyDto, user?: RequestUser) {
    if (!dto.title) throw new BadRequestException('Nhập nội dung chuyến xe');
    if (!dto.startAt || !dto.endAt) throw new BadRequestException('Nhập thời gian đón và trả');
    const startAt = new Date(dto.startAt);
    const endAt = new Date(dto.endAt);
    this.assertSpan(startAt, endAt);
    const orderId = await this.resolveOrderId(dto.orderCode, user);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.vehicleSchedule.create({
        data: {
          title: dto.title!,
          route: dto.route ?? null,
          pickupPlace: dto.pickupPlace ?? null,
          startAt,
          endAt,
          passengers: dto.passengers ?? null,
          orderId,
          revenue: dto.revenue ?? 0,
          cost: dto.cost ?? 0,
          note: dto.note ?? null,
          status: 'PENDING',
          requestedById: user?.id ?? null,
          requestedBy: user?.name ?? null,
        },
        include: SCHEDULE_INCLUDE,
      });
      const approvers = await this.approverIds(tx, user?.id);
      await notifyUsers(tx, approvers, {
        kind: 'vehicle.request',
        title: `${user?.name || 'Nhân viên'} đặt xe: ${created.title}`,
        body: `${formatVn(startAt)} → ${formatVn(endAt)}${created.passengers ? ` · ${created.passengers} khách` : ''}`,
        link: '/vehicles?tab=pending',
      });
      return created;
    });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  async updateSchedule(id: string, dto: VehicleScheduleBodyDto, user?: RequestUser) {
    const current = await this.findSchedule(id);
    const manager = can(user, 'vehicle.manage');
    if (!manager && current.requestedById !== user?.id) throw new ForbiddenException('Chỉ người đặt hoặc điều hành xe được sửa chuyến này');
    if (!manager && current.status !== 'PENDING') throw new BadRequestException('Chuyến đã duyệt, liên hệ điều hành xe để sửa');
    if (current.status === 'CANCELLED' || current.status === 'REJECTED') throw new BadRequestException('Chuyến đã hủy hoặc bị từ chối');
    const startAt = dto.startAt ? new Date(dto.startAt) : current.startAt;
    const endAt = dto.endAt ? new Date(dto.endAt) : current.endAt;
    this.assertSpan(startAt, endAt);
    const data: Prisma.VehicleScheduleUncheckedUpdateInput = { startAt, endAt };
    for (const key of ['title', 'route', 'pickupPlace', 'passengers', 'note', 'revenue', 'cost'] as const) {
      if (dto[key] !== undefined) (data as Record<string, unknown>)[key] = dto[key];
    }
    if (dto.orderCode !== undefined) data.orderId = await this.resolveOrderId(dto.orderCode, user);
    if (manager) {
      if (dto.vehicleId !== undefined) data.vehicleId = dto.vehicleId || null;
      if (dto.driverName !== undefined) data.driverName = dto.driverName ?? null;
      if (dto.driverPhone !== undefined) data.driverPhone = dto.driverPhone ?? null;
    }
    const vehicleId = (data.vehicleId as string | null | undefined) ?? current.vehicleId;
    const row = await this.prisma.$transaction(async (tx) => {
      if (BLOCKING_STATUSES.includes(current.status) && vehicleId) {
        await this.assertVehicleFree(tx, { id, vehicleId, startAt, endAt, passengers: (data.passengers as number | undefined) ?? current.passengers });
      }
      return tx.vehicleSchedule.update({ where: { id }, data, include: SCHEDULE_INCLUDE });
    });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  async approve(id: string, dto: ApproveVehicleScheduleDto, user?: RequestUser) {
    const current = await this.findSchedule(id);
    if (current.status !== 'PENDING') throw new BadRequestException('Chỉ duyệt được chuyến đang chờ duyệt');
    const vehicle = await this.findVehicle(dto.vehicleId);
    if (!vehicle.isActive) throw new BadRequestException(`Xe ${vehicle.plateNumber} đang ngừng hoạt động`);
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertVehicleFree(tx, { id, vehicleId: vehicle.id, startAt: current.startAt, endAt: current.endAt, passengers: current.passengers });
      // Someone else may have approved, rejected or cancelled it while this request waited for the lock.
      const claimed = await tx.vehicleSchedule.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED' } });
      if (!claimed.count) throw new ConflictException('Yêu cầu này vừa được người khác xử lý, tải lại trang để xem.');
      const updated = await tx.vehicleSchedule.update({
        where: { id },
        data: {
          status: 'APPROVED',
          vehicleId: vehicle.id,
          driverName: dto.driverName ?? vehicle.driverName,
          driverPhone: dto.driverPhone ?? vehicle.driverPhone,
          ...(dto.cost !== undefined ? { cost: dto.cost } : {}),
          approvedById: user?.id ?? null,
          approvedBy: user?.name ?? null,
          approvedAt: new Date(),
          rejectReason: null,
        },
        include: SCHEDULE_INCLUDE,
      });
      if (current.requestedById && current.requestedById !== user?.id) {
        await notifyUsers(tx, [current.requestedById], {
          kind: 'vehicle.approved',
          title: `Đã duyệt xe ${vehicle.plateNumber}: ${current.title}`,
          body: `${formatVn(current.startAt)} · Tài xế ${updated.driverName || 'chưa có'}${updated.driverPhone ? ` (${updated.driverPhone})` : ''}`,
          link: '/vehicles?tab=calendar',
        });
      }
      return updated;
    });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  async reject(id: string, dto: RejectVehicleScheduleDto, user?: RequestUser) {
    const current = await this.findSchedule(id);
    if (current.status !== 'PENDING') throw new BadRequestException('Chỉ từ chối được chuyến đang chờ duyệt');
    if (!dto.reason) throw new BadRequestException('Nhập lý do từ chối');
    const row = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.vehicleSchedule.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED' } });
      if (!claimed.count) throw new ConflictException('Yêu cầu này vừa được người khác xử lý, tải lại trang để xem.');
      const updated = await tx.vehicleSchedule.update({
        where: { id },
        data: { status: 'REJECTED', rejectReason: dto.reason, approvedById: user?.id ?? null, approvedBy: user?.name ?? null, approvedAt: new Date() },
        include: SCHEDULE_INCLUDE,
      });
      if (current.requestedById && current.requestedById !== user?.id) {
        await notifyUsers(tx, [current.requestedById], {
          kind: 'vehicle.rejected',
          title: `Yêu cầu xe bị từ chối: ${current.title}`,
          body: dto.reason,
          link: '/vehicles?tab=pending',
        });
      }
      return updated;
    });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  async cancel(id: string, user?: RequestUser) {
    const current = await this.findSchedule(id);
    if (!can(user, 'vehicle.manage') && current.requestedById !== user?.id) throw new ForbiddenException('Chỉ người đặt hoặc điều hành xe được hủy chuyến này');
    if (!['PENDING', 'APPROVED'].includes(current.status)) throw new BadRequestException('Chuyến này không hủy được nữa');
    const row = await this.prisma.vehicleSchedule.update({ where: { id }, data: { status: 'CANCELLED' }, include: SCHEDULE_INCLUDE });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  async complete(id: string, user?: RequestUser) {
    const current = await this.findSchedule(id);
    if (current.status !== 'APPROVED') throw new BadRequestException('Chỉ hoàn thành được chuyến đã duyệt');
    const row = await this.prisma.vehicleSchedule.update({ where: { id }, data: { status: 'COMPLETED' }, include: SCHEDULE_INCLUDE });
    return schedulePayload(row, await this.hiddenOrderIds([row], user));
  }

  // ---------- Report ----------

  async report(query: VehicleReportQueryDto) {
    const from = new Date(query.from);
    const to = new Date(query.to);
    if (!(to > from)) throw new BadRequestException('Khoảng ngày không hợp lệ');
    if (to.getTime() - from.getTime() > 400 * DAY) throw new BadRequestException('Báo cáo tối đa 400 ngày');
    const [vehicles, trips] = await Promise.all([
      this.prisma.vehicle.findMany({ select: { id: true, plateNumber: true, name: true, seats: true, ownership: true, isActive: true } }),
      this.prisma.vehicleSchedule.findMany({
        where: { status: { in: ['APPROVED', 'COMPLETED'] }, vehicleId: { not: null }, startAt: { lt: to }, endAt: { gt: from } },
        select: { vehicleId: true, startAt: true, endAt: true, revenue: true, cost: true, passengers: true },
      }),
    ]);
    const used = new Set(trips.map((trip) => trip.vehicleId));
    const listed = vehicles.filter((vehicle) => vehicle.isActive || used.has(vehicle.id));
    return {
      from,
      to,
      ...vehicleUsageReport(
        listed,
        trips.map((trip) => ({ ...trip, revenue: Number(trip.revenue), cost: Number(trip.cost) })),
        from,
        to,
      ),
    };
  }

  // ---------- Helpers ----------

  private assertSpan(startAt: Date, endAt: Date) {
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) throw new BadRequestException('Thời gian không hợp lệ');
    if (endAt <= startAt) throw new BadRequestException('Giờ trả phải sau giờ đón');
    if (endAt.getTime() - startAt.getTime() > MAX_TRIP_DAYS * DAY) throw new BadRequestException(`Một chuyến xe tối đa ${MAX_TRIP_DAYS} ngày`);
  }

  /**
   * Seat and clash check. Runs inside the caller's transaction and locks the vehicle row first,
   * so two approvals for the same car at the same moment cannot both pass.
   */
  private async assertVehicleFree(db: Prisma.TransactionClient, candidate: { id: string; vehicleId: string; startAt: Date; endAt: Date; passengers: number | null }) {
    await db.$queryRaw`SELECT id FROM "Vehicle" WHERE id = ${candidate.vehicleId} FOR UPDATE`;
    const vehicle = await db.vehicle.findUnique({ where: { id: candidate.vehicleId } });
    if (!vehicle) throw new NotFoundException('Không tìm thấy xe');
    if (!vehicle.isActive) throw new BadRequestException(`Xe ${vehicle.plateNumber} đang ngừng hoạt động`);
    if (candidate.passengers && candidate.passengers > vehicle.seats) {
      throw new BadRequestException(`Xe ${vehicle.plateNumber} chỉ có ${vehicle.seats} chỗ, chuyến cần ${candidate.passengers} khách`);
    }
    const others = await db.vehicleSchedule.findMany({
      where: { vehicleId: candidate.vehicleId, id: { not: candidate.id }, status: { in: ['APPROVED', 'COMPLETED'] }, startAt: { lt: candidate.endAt }, endAt: { gt: candidate.startAt } },
      select: { id: true, vehicleId: true, startAt: true, endAt: true, status: true, title: true },
    });
    const clashes = findVehicleClashes({ ...candidate, status: 'APPROVED' }, others);
    if (clashes.length) {
      const first = others.find((other) => other.id === clashes[0].id)!;
      throw new ConflictException(`Xe ${vehicle.plateNumber} đã có chuyến "${first.title}" từ ${formatVn(first.startAt)} đến ${formatVn(first.endAt)}`);
    }
  }

  /** Order ids on these trips that the viewer's branch/department scope does not cover. */
  private async hiddenOrderIds(rows: Array<{ orderId: string | null }>, user?: RequestUser) {
    const ids = [...new Set(rows.map((row) => row.orderId).filter((id): id is string => Boolean(id)))];
    if (!ids.length || !user || hasUnrestrictedDataScope(user)) return new Set<string>();
    const visible = await this.prisma.order.findMany({
      where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ id: { in: ids }, deletedAt: null }, user),
      select: { id: true },
    });
    const seen = new Set(visible.map((order) => order.id));
    return new Set(ids.filter((id) => !seen.has(id)));
  }

  private async findSchedule(id: string) {
    const row = await this.prisma.vehicleSchedule.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Không tìm thấy chuyến xe');
    return row;
  }

  private async resolveOrderId(code: string | undefined, user?: RequestUser) {
    if (!code) return null;
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ deletedAt: null, OR: [{ systemCode: { equals: code, mode: 'insensitive' } }, { tourCode: { equals: code, mode: 'insensitive' } }] }, user),
      select: { id: true },
    });
    if (!order) throw new BadRequestException(`Không tìm thấy đơn hàng ${code}`);
    return order.id;
  }

  /** Active users whose roles may approve vehicle requests. */
  private async approverIds(db: Prisma.TransactionClient, exceptUserId?: string) {
    const users = await db.user.findMany({
      where: {
        status: 'ACTIVE',
        roles: { some: { role: { status: 'ACTIVE', permissions: { some: { permission: { in: ['vehicle.approve', '*'] } } } } } },
      },
      select: { id: true },
      take: 50,
    });
    return users.map((row) => row.id).filter((id) => id !== exceptUserId);
  }
}

export function normalizePlate(value: string) {
  return value.trim().toUpperCase().replace(/\s+/g, ' ');
}

function formatVn(date: Date) {
  return new Date(date).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
}
