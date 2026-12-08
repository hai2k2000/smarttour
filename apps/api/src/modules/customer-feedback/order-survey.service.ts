import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { FeedbackStatus, OrderStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';
import { MailService } from '../mail/mail.service';
import { PublicSurveyDto } from './dto/public-survey.dto';

const COMPANY_ID = 'default';
const DAY = 24 * 60 * 60 * 1000;
const VN_OFFSET = 7 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;
/** The link keeps working this many days after the tour ends. */
export const SURVEY_OPEN_DAYS = 60;
/** The after-tour sweep only emails tours that ended in the last few days, so turning it on does not mail old customers. */
export const SURVEY_AUTO_SEND_LOOKBACK_DAYS = 7;
export const SURVEY_RESPONSES_PER_ORDER = 200;
export const SURVEY_RESPONSES_PER_IP = 10;
const SURVEY_IP_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_SWEEP_MS = 60 * 60 * 1000;

export const DEFAULT_SURVEY_QUESTIONS = ['Hướng dẫn viên', 'Xe và tài xế', 'Khách sạn', 'Ăn uống', 'Lịch trình tour'];

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

export function newSurveyToken() {
  return randomBytes(24).toString('base64url');
}

/** Interval for the after-tour survey sweep; SURVEY_SWEEP_INTERVAL_MS=0 turns it off. */
export function surveySweepIntervalMs(raw = process.env.SURVEY_SWEEP_INTERVAL_MS) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_SWEEP_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_SWEEP_MS;
  if (value === 0) return 0;
  return Math.max(value, 60_000);
}

/** Start of today in Vietnam, as a UTC instant: a tour "has ended" once its end date is before this. */
export function vnStartOfToday(now = new Date()) {
  return new Date(Math.floor((now.getTime() + VN_OFFSET) / DAY) * DAY - VN_OFFSET);
}

export function surveyUrl(token: string, base = process.env.SMARTTOUR_WEB_URL) {
  const origin = base?.trim().replace(/\/+$/, '');
  return origin ? `${origin}/khao-sat/${token}` : null;
}

/** One line per question answer, kept in the feedback comment so the existing feedback screens show it. */
export function surveyComment(dto: Pick<PublicSurveyDto, 'answers' | 'comment'>) {
  const lines = (dto.answers ?? [])
    .filter((row) => row.question?.trim() && (row.score || row.note?.trim()))
    .map((row) => `${row.question.trim()}: ${row.score ? `${row.score}/5` : '-'}${row.note?.trim() ? ` (${row.note.trim()})` : ''}`);
  const comment = dto.comment?.trim();
  return [comment, lines.length ? `Chi tiết:\n${lines.join('\n')}` : null].filter(Boolean).join('\n\n') || null;
}

type Window = { count: number; startedAt: number };

/**
 * Customer survey after a tour (TourKit: tự động gửi link khảo sát). Each order gets a secret link /khao-sat/<token>;
 * answers become OrderFeedback rows (channel ONLINE_SURVEY) so they show up in Chăm sóc khách hàng.
 */
@Injectable()
export class OrderSurveyService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OrderSurveyService.name);
  private readonly perIp = new Map<string, Window>();
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly mail: MailService) {}

  onApplicationBootstrap() {
    const interval = surveySweepIntervalMs();
    if (!interval) return;
    this.timer = setInterval(() => void this.sweep(), interval);
    this.timer.unref?.();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async scopedOrder(orderId: string, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ id: orderId, deletedAt: null }, user),
      select: { id: true, surveyToken: true, surveySentAt: true, customerEmail: true, status: true },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  private async ensureToken(orderId: string, current: string | null) {
    if (current) return current;
    const token = newSurveyToken();
    const updated = await this.prisma.order.updateMany({ where: { id: orderId, surveyToken: null }, data: { surveyToken: token } });
    if (updated.count) return token;
    const row = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { surveyToken: true } });
    return row.surveyToken as string;
  }

  /** Link for the order screen ("Tạo link khảo sát"); the web adds its own origin when SMARTTOUR_WEB_URL is not set. */
  async link(orderId: string, user?: RequestUser) {
    const order = await this.scopedOrder(orderId, user);
    const token = await this.ensureToken(order.id, order.surveyToken);
    const responses = await this.prisma.orderFeedback.count({ where: { orderId: order.id, channel: 'ONLINE_SURVEY' } });
    return { token, path: `/khao-sat/${token}`, url: surveyUrl(token), sentAt: order.surveySentAt, customerEmail: order.customerEmail, responses };
  }

  async sendNow(orderId: string, user?: RequestUser) {
    const order = await this.scopedOrder(orderId, user);
    if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Đơn đã hủy, không gửi khảo sát.');
    if (!order.customerEmail) throw new BadRequestException('Đơn chưa có email khách hàng.');
    const token = await this.ensureToken(order.id, order.surveyToken);
    const sentAt = await this.sendEmail(order.id, token);
    return { ...(await this.link(order.id, user)), sentAt };
  }

  private async sendEmail(orderId: string, token: string) {
    const url = surveyUrl(token);
    if (!url) throw new BadRequestException('Chưa cấu hình SMARTTOUR_WEB_URL nên không tạo được link khảo sát đầy đủ trong email.');
    const [order, company] = await Promise.all([
      this.prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { name: true, systemCode: true, customerName: true, customerEmail: true } }),
      this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { name: true, phone: true } }),
    ]);
    if (!order.customerEmail) throw new BadRequestException('Đơn chưa có email khách hàng.');
    const companyName = company?.name || 'Công ty du lịch';
    const greeting = order.customerName ? `Kính gửi ${order.customerName},` : 'Kính gửi Quý khách,';
    const text = `${greeting}\n\nCảm ơn Quý khách đã đi tour "${order.name}" cùng ${companyName}. Mời Quý khách dành 2 phút đánh giá chuyến đi tại:\n${url}\n\nÝ kiến của Quý khách giúp chúng tôi phục vụ tốt hơn.\n${companyName}${company?.phone ? ` - ${company.phone}` : ''}`;
    const html = `<p>${escapeHtml(greeting)}</p><p>Cảm ơn Quý khách đã đi tour <strong>${escapeHtml(order.name)}</strong> cùng ${escapeHtml(companyName)}. Mời Quý khách dành 2 phút đánh giá chuyến đi:</p><p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:6px;text-decoration:none">Đánh giá chuyến đi</a></p><p>Ý kiến của Quý khách giúp chúng tôi phục vụ tốt hơn.<br>${escapeHtml(companyName)}${company?.phone ? ` - ${escapeHtml(company.phone)}` : ''}</p>`;
    await this.mail.send({ to: [order.customerEmail], subject: `Mời Quý khách đánh giá chuyến đi ${order.name}`, text, html });
    const sentAt = new Date();
    await this.prisma.order.update({ where: { id: orderId }, data: { surveySentAt: sentAt } });
    return sentAt;
  }

  /**
   * Emails the link for tours that ended in the last 7 days, once per order, when the company turned it on.
   * Each order is claimed with a conditional update first, so several API instances do not email twice.
   */
  async sweep(now = new Date()) {
    if (this.running || !this.mail.isConfigured() || !surveyUrl('x')) return 0;
    this.running = true;
    let sent = 0;
    try {
      const company = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { autoSendSurveys: true } });
      if (!company?.autoSendSurveys) return 0;
      const today = vnStartOfToday(now);
      const orders = await this.prisma.order.findMany({
        where: {
          deletedAt: null,
          status: { not: OrderStatus.CANCELLED },
          surveySentAt: null,
          customerEmail: { not: null },
          endDate: { lt: today, gte: new Date(today.getTime() - SURVEY_AUTO_SEND_LOOKBACK_DAYS * DAY) },
        },
        select: { id: true, surveyToken: true },
        take: 50,
        orderBy: { endDate: 'asc' },
      });
      for (const order of orders) {
        const claimedAt = new Date();
        const claim = await this.prisma.order.updateMany({ where: { id: order.id, surveySentAt: null }, data: { surveySentAt: claimedAt } });
        if (!claim.count) continue;
        try {
          await this.sendEmail(order.id, await this.ensureToken(order.id, order.surveyToken));
          sent += 1;
        } catch (error) {
          // Leave it marked so a bad address is not retried every hour; staff can resend from the order.
          this.logger.warn(`Survey email failed for order ${order.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (sent) this.logger.log(`Survey links emailed: ${sent}`);
      return sent;
    } finally {
      this.running = false;
    }
  }

  private async orderForToken(token: string) {
    if (!TOKEN_PATTERN.test(token)) throw new NotFoundException('Link khảo sát không tồn tại.');
    const order = await this.prisma.order.findUnique({
      where: { surveyToken: token },
      select: { id: true, name: true, startDate: true, endDate: true, status: true, deletedAt: true, customerId: true, surveyQuestions: { orderBy: { sortOrder: 'asc' }, select: { question: true } } },
    });
    if (!order || order.deletedAt || order.status === OrderStatus.CANCELLED) throw new NotFoundException('Link khảo sát không tồn tại.');
    const closesAt = order.endDate ? new Date(order.endDate.getTime() + SURVEY_OPEN_DAYS * DAY) : null;
    return { order, closed: Boolean(closesAt && closesAt.getTime() < Date.now()) };
  }

  /** What the public page shows: tour name and dates, company, questions. No customer data. */
  async publicInfo(token: string) {
    const { order, closed } = await this.orderForToken(token);
    const company = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select: { name: true, phone: true, logoUrl: true } });
    const questions = order.surveyQuestions.map((row) => row.question.trim()).filter(Boolean);
    return {
      tourName: order.name,
      startDate: order.startDate,
      endDate: order.endDate,
      closed,
      company: company ?? null,
      questions: questions.length ? questions : DEFAULT_SURVEY_QUESTIONS,
    };
  }

  async submit(token: string, dto: PublicSurveyDto, ip: string) {
    const { order, closed } = await this.orderForToken(token);
    if (dto.website) return { ok: true };
    if (closed) throw new BadRequestException('Khảo sát cho chuyến đi này đã đóng.');
    this.assertNotThrottled(ip);
    const responses = await this.prisma.orderFeedback.count({ where: { orderId: order.id, channel: 'ONLINE_SURVEY' } });
    if (responses >= SURVEY_RESPONSES_PER_ORDER) throw new HttpException('Khảo sát đã nhận đủ phản hồi.', HttpStatus.TOO_MANY_REQUESTS);
    await this.prisma.orderFeedback.create({
      data: {
        orderId: order.id,
        customerId: order.customerId,
        memberName: dto.fullName.trim(),
        phone: dto.phone?.trim() || null,
        score: dto.score,
        comment: surveyComment(dto),
        channel: 'ONLINE_SURVEY',
        status: FeedbackStatus.RATED,
        ratedAt: new Date(),
        createdBy: 'Khách tự đánh giá (link khảo sát)',
      },
    });
    return { ok: true };
  }

  private assertNotThrottled(ip: string) {
    const now = Date.now();
    const window = this.perIp.get(ip);
    if (!window || now - window.startedAt > SURVEY_IP_WINDOW_MS) {
      this.perIp.set(ip, { count: 1, startedAt: now });
      if (this.perIp.size > 5000) this.perIp.clear();
      return;
    }
    if (window.count >= SURVEY_RESPONSES_PER_IP) throw new HttpException('Bạn đã gửi quá nhiều lần, vui lòng thử lại sau.', HttpStatus.TOO_MANY_REQUESTS);
    window.count += 1;
  }
}
