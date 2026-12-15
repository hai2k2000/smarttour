import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';

const VN_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Ngày làm việc theo giờ Việt Nam, dạng YYYY-MM-DD. */
export function vnWorkDate(now = new Date()) {
  return VN_DATE.format(now);
}

export function monthOrCurrent(month?: string, now = new Date()) {
  if (!month) return vnWorkDate(now).slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
  return month;
}

const RECORD_SELECT = { id: true, workDate: true, checkInAt: true, checkOutAt: true, note: true } as const;

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  async mine(user: RequestUser, month?: string) {
    const target = monthOrCurrent(month);
    const today = vnWorkDate();
    const [records, todayRecord] = await Promise.all([
      this.prisma.attendanceRecord.findMany({ where: { userId: user.id, workDate: { startsWith: target } }, orderBy: { workDate: 'asc' }, select: RECORD_SELECT }),
      this.prisma.attendanceRecord.findUnique({ where: { userId_workDate: { userId: user.id, workDate: today } }, select: RECORD_SELECT }),
    ]);
    return { month: target, today, todayRecord, records };
  }

  async checkIn(user: RequestUser, note?: string) {
    const workDate = vnWorkDate();
    const existing = await this.prisma.attendanceRecord.findUnique({ where: { userId_workDate: { userId: user.id, workDate } } });
    if (existing?.checkInAt) throw new ConflictException('Hôm nay bạn đã chấm công vào ca');
    return this.prisma.attendanceRecord.upsert({
      where: { userId_workDate: { userId: user.id, workDate } },
      create: { userId: user.id, workDate, checkInAt: new Date(), note: note?.trim() || null },
      update: { checkInAt: new Date() },
      select: RECORD_SELECT,
    });
  }

  /** Ra ca được bấm lại nhiều lần; lấy giờ bấm cuối cùng. */
  async checkOut(user: RequestUser, note?: string) {
    const workDate = vnWorkDate();
    const existing = await this.prisma.attendanceRecord.findUnique({ where: { userId_workDate: { userId: user.id, workDate } } });
    if (!existing?.checkInAt) throw new BadRequestException('Bạn chưa chấm công vào ca hôm nay');
    return this.prisma.attendanceRecord.update({
      where: { id: existing.id },
      data: { checkOutAt: new Date(), ...(note?.trim() ? { note: note.trim() } : {}) },
      select: RECORD_SELECT,
    });
  }

  /** Bảng chấm công cả tháng cho quản lý, theo phạm vi chi nhánh/phòng ban của người xem. */
  async team(user: RequestUser, month?: string) {
    const target = monthOrCurrent(month);
    const users = await this.prisma.user.findMany({
      where: branchDepartmentScopeWhere({ status: 'ACTIVE' }, user),
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        username: true,
        branch: true,
        department: true,
        attendanceRecords: { where: { workDate: { startsWith: target } }, orderBy: { workDate: 'asc' }, select: RECORD_SELECT },
      },
    });
    return { month: target, users };
  }
}
