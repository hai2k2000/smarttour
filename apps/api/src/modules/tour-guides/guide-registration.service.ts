import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { hasUnrestrictedDataScope, RequestUser } from '../auth/data-scope';
import { GuideApprovalDto, GuideRegistrationDto } from './dto/guide-registration.dto';

const COMPANY_ID = 'default';
export const GUIDE_REGISTRATION_SOURCE = 'ONLINE';
/** Sign-ups allowed per client IP in one window, and for the whole link, to keep spam out of the pending list. */
export const GUIDE_REGISTRATION_PER_IP = 5;
export const GUIDE_REGISTRATION_PER_LINK = 200;
const GUIDE_REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;

export function newGuideRegistrationToken() {
  return randomBytes(24).toString('base64url');
}

/** HDV-ON-yymmdd-XXXX: readable, and the random tail avoids collisions between sign-ups on the same day. */
export function onlineGuideCode(now = new Date(), random = randomBytes(3).toString('hex').toUpperCase()) {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const yymmdd = vn.toISOString().slice(2, 10).replace(/-/g, '');
  return `HDV-ON-${yymmdd}-${random.slice(0, 4)}`;
}

function sameToken(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

type Window = { count: number; startedAt: number };

@Injectable()
export class GuideRegistrationService {
  private readonly perIp = new Map<string, Window>();
  private linkWindow: Window = { count: 0, startedAt: 0 };

  constructor(private readonly prisma: PrismaService) {}

  async linkStatus() {
    const row = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { guideRegistrationToken: true } });
    return { token: row?.guideRegistrationToken ?? null };
  }

  /** Makes a new link; any older link stops working. */
  async createLink(user?: RequestUser) {
    this.assertCompanyWide(user);
    const token = newGuideRegistrationToken();
    await this.prisma.companySetting.upsert({
      where: { id: COMPANY_ID },
      create: { id: COMPANY_ID, guideRegistrationToken: token, updatedBy: user?.id ?? null },
      update: { guideRegistrationToken: token, updatedBy: user?.id ?? null },
    });
    return { token };
  }

  async revokeLink(user?: RequestUser) {
    this.assertCompanyWide(user);
    await this.prisma.companySetting.updateMany({ where: { id: COMPANY_ID }, data: { guideRegistrationToken: null, updatedBy: user?.id ?? null } });
    return { token: null };
  }

  async publicInfo(token: string) {
    await this.assertToken(token);
    const company = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { name: true, phone: true, email: true, logoUrl: true } });
    return { ok: true, company: company ?? null };
  }

  /**
   * Creates the guide as PENDING. The reply is the same whether or not the phone/email is already on file,
   * so the public form cannot be used to look up who is a guide here.
   */
  async register(token: string, dto: GuideRegistrationDto, ip: string) {
    await this.assertToken(token);
    if (dto.website) return { ok: true };
    this.assertNotThrottled(ip);
    const email = dto.email?.toLowerCase();
    const phone = dto.phone.trim();
    const existing = await this.prisma.guideProfile.findFirst({
      where: { deletedAt: null, OR: [{ phone }, ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : [])] },
      select: { id: true },
    });
    if (existing) return { ok: true };
    const dateOnly = (value?: string) => (value ? new Date(`${value.slice(0, 10)}T00:00:00.000Z`) : null);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await this.prisma.guideProfile.create({
          data: {
            guideCode: onlineGuideCode(),
            fullName: dto.fullName.trim(),
            phone,
            email: email ?? null,
            birthday: dateOnly(dto.birthday),
            gender: dto.gender ?? null,
            address: dto.address ?? null,
            guideType: dto.guideType ?? null,
            languages: dto.languages ?? [],
            markets: dto.markets ?? [],
            description: dto.description ?? null,
            status: 'PENDING',
            source: GUIDE_REGISTRATION_SOURCE,
            cards: dto.cardNumber || dto.cardType
              ? { create: [{ cardType: dto.cardType ? `Thẻ HDV ${dto.cardType.toLowerCase()}` : 'Thẻ hướng dẫn viên', cardNumber: dto.cardNumber ?? null, expiredDate: dateOnly(dto.cardExpiredDate) }] }
              : undefined,
            documents: dto.passportNo
              ? { create: [{ documentType: 'Passport', documentNo: dto.passportNo, expiredDate: dateOnly(dto.passportExpiredDate) }] }
              : undefined,
          },
        });
        return { ok: true };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
        throw error;
      }
    }
    throw new ConflictException('Không tạo được mã hồ sơ, vui lòng gửi lại');
  }

  /** Approve → ACTIVE (shows in the order guide picker). Reject → removed from the list, reason kept in the note. */
  async decide(id: string, dto: GuideApprovalDto, user?: RequestUser) {
    this.assertCompanyWide(user);
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; status: string; comment: string | null }>>`SELECT "id", "status", "comment" FROM "GuideProfile" WHERE "id" = ${id} AND "deletedAt" IS NULL FOR UPDATE`;
      const guide = rows[0];
      if (!guide) throw new NotFoundException('Không tìm thấy hồ sơ hướng dẫn viên');
      if (guide.status !== 'PENDING') throw new BadRequestException('Hồ sơ này không ở trạng thái chờ duyệt');
      if (dto.decision === 'REJECT' && !dto.reason) throw new BadRequestException('Cần nhập lý do từ chối');
      const stamp = new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      const line = dto.decision === 'APPROVE' ? `Duyệt hồ sơ đăng ký online ${stamp}` : `Từ chối hồ sơ đăng ký online ${stamp}: ${dto.reason}`;
      const comment = [guide.comment, line].filter(Boolean).join('\n').slice(0, 4000);
      return tx.guideProfile.update({
        where: { id },
        data: dto.decision === 'APPROVE' ? { status: 'ACTIVE', comment } : { status: 'INACTIVE', comment, deletedAt: new Date() },
        select: { id: true, guideCode: true, status: true, deletedAt: true },
      });
    });
  }

  private async assertToken(token: string) {
    if (!TOKEN_PATTERN.test(token)) throw new NotFoundException('Link đăng ký không còn hiệu lực');
    const row = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { guideRegistrationToken: true } });
    if (!row?.guideRegistrationToken || !sameToken(row.guideRegistrationToken, token)) throw new NotFoundException('Link đăng ký không còn hiệu lực');
  }

  /** Pending guides have no tour yet, so only company-wide staff can see them; the same staff manage the link. */
  private assertCompanyWide(user?: RequestUser) {
    if (user && !hasUnrestrictedDataScope(user)) throw new BadRequestException('Chỉ người dùng có phạm vi dữ liệu toàn công ty mới quản lý được đăng ký HDV online');
  }

  private assertNotThrottled(ip: string, now = Date.now()) {
    if (now - this.linkWindow.startedAt > GUIDE_REGISTRATION_WINDOW_MS) this.linkWindow = { count: 0, startedAt: now };
    let entry = this.perIp.get(ip);
    if (!entry || now - entry.startedAt > GUIDE_REGISTRATION_WINDOW_MS) entry = { count: 0, startedAt: now };
    if (entry.count >= GUIDE_REGISTRATION_PER_IP || this.linkWindow.count >= GUIDE_REGISTRATION_PER_LINK) {
      throw new HttpException('Bạn đã gửi quá nhiều lần, vui lòng thử lại sau', HttpStatus.TOO_MANY_REQUESTS);
    }
    entry.count += 1;
    this.linkWindow.count += 1;
    this.perIp.set(ip, entry);
    if (this.perIp.size > 5000) {
      for (const [key, value] of this.perIp) if (now - value.startedAt > GUIDE_REGISTRATION_WINDOW_MS) this.perIp.delete(key);
    }
  }
}
