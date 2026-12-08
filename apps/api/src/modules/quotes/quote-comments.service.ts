import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { RequestUser, userPermissions } from '../auth/data-scope';
import { MailService } from '../mail/mail.service';
import { notifyUsers } from '../notifications/notifications.service';
import { QuotesService } from './quotes.service';

export const QUOTE_COMMENT_MAX = 4000;
export const QUOTE_COMMENT_MAX_MENTIONS = 20;
export const QUOTE_MENTION_NO_ACCESS = 'Báo giá này nằm ngoài phạm vi dữ liệu của bạn nên nội dung bình luận không hiển thị. Liên hệ người nhắc nếu cần xem.';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char);

/**
 * Comments on a tour quote (TourKit: bình luận, tag @ người nhận thông báo).
 * Anyone who can see the quote can read and add comments; mentioned active staff get an email when SMTP is set up.
 */
@Injectable()
export class QuoteCommentsService {
  private readonly logger = new Logger(QuoteCommentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly quotes: QuotesService,
    private readonly mail: MailService,
  ) {}

  async list(quoteId: string, user?: RequestUser) {
    await this.quotes.getTourQuote(quoteId, user);
    const comments = await this.prisma.tourQuoteComment.findMany({ where: { quoteId }, orderBy: { createdAt: 'asc' }, take: 500 });
    const ids = [...new Set(comments.flatMap((comment) => comment.mentionUserIds))];
    const users = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((row) => [row.id, row.name]));
    return comments.map((comment) => ({
      ...comment,
      mentions: comment.mentionUserIds.map((id) => ({ id, name: names.get(id) ?? 'Nhân viên đã xóa' })),
      canDelete: this.canDelete(comment, user),
    }));
  }

  async add(quoteId: string, dto: { content?: string; mentionUserIds?: string[] }, user?: RequestUser) {
    const quote = await this.quotes.getTourQuote(quoteId, user);
    const content = (dto.content ?? '').trim();
    if (!content) throw new BadRequestException('Nội dung bình luận không được để trống.');
    if (content.length > QUOTE_COMMENT_MAX) throw new BadRequestException(`Bình luận tối đa ${QUOTE_COMMENT_MAX} ký tự.`);
    const requested = [...new Set((dto.mentionUserIds ?? []).map((id) => String(id).trim()).filter(Boolean))];
    if (requested.length > QUOTE_COMMENT_MAX_MENTIONS) throw new BadRequestException(`Chỉ nhắc tối đa ${QUOTE_COMMENT_MAX_MENTIONS} người.`);
    const mentioned = requested.length
      ? await this.prisma.user.findMany({ where: { id: { in: requested }, status: 'ACTIVE' }, include: { roles: { include: { role: { include: { permissions: true } } } } } })
      : [];
    if (mentioned.length !== requested.length) throw new BadRequestException('Có người được nhắc không tồn tại hoặc đã nghỉ.');
    const author = user?.name || user?.email || user?.username || 'Hệ thống';
    const comment = await this.prisma.tourQuoteComment.create({
      data: { quoteId, content, mentionUserIds: mentioned.map((row) => row.id), createdById: user?.id ?? null, createdBy: author },
    });
    // A mentioned person only gets the comment text if they could open the quote themselves.
    const others = mentioned.filter((row) => row.id !== user?.id);
    const allowed: typeof others = [];
    const outside: typeof others = [];
    for (const person of others) ((await this.quotes.canViewTourQuote(quoteId, person)) ? allowed : outside).push(person);
    await notifyUsers(this.prisma, allowed.map((row) => row.id), {
      kind: 'QUOTE_MENTION',
      title: `${author} nhắc bạn trong báo giá ${quote.quoteCode}`,
      body: content.slice(0, 300),
      link: `/quotes/tours?open=${encodeURIComponent(quoteId)}`,
    });
    await notifyUsers(this.prisma, outside.map((row) => row.id), {
      kind: 'QUOTE_MENTION',
      title: `${author} nhắc bạn trong báo giá ${quote.quoteCode}`,
      body: QUOTE_MENTION_NO_ACCESS,
    });
    const info = { quoteCode: quote.quoteCode, tourName: quote.tourName ?? quote.tourCode, author };
    const emailed = (await this.notify(allowed, { ...info, content })) + (await this.notify(outside, { ...info, content: null }));
    return { ...comment, mentions: mentioned.map(({ id, name }) => ({ id, name })), canDelete: true, emailed };
  }

  async remove(quoteId: string, commentId: string, user?: RequestUser) {
    await this.quotes.getTourQuote(quoteId, user);
    const comment = await this.prisma.tourQuoteComment.findFirst({ where: { id: commentId, quoteId } });
    if (!comment) throw new NotFoundException('Không tìm thấy bình luận.');
    if (!this.canDelete(comment, user)) throw new ForbiddenException('Chỉ người viết hoặc người quản lý báo giá được xóa bình luận.');
    await this.prisma.tourQuoteComment.delete({ where: { id: commentId } });
    return { ok: true };
  }

  private canDelete(comment: { createdById: string | null }, user?: RequestUser) {
    if (!user) return false;
    const permissions = userPermissions(user);
    return comment.createdById === user.id || permissions.has('*') || permissions.has('quote.manage');
  }

  /** Best effort: a failed email never loses the comment. Returns how many people were emailed. */
  private async notify(recipients: Array<{ email: string | null; name: string }>, info: { quoteCode: string; tourName: string; author: string; content: string | null }) {
    const to = recipients.map((row) => row.email).filter((email): email is string => Boolean(email));
    if (!to.length || !this.mail.isConfigured()) return 0;
    const subject = `[SmartTour] ${info.author} nhắc bạn trong báo giá ${info.quoteCode}`;
    // content === null: the recipient cannot open this quote, so neither the comment nor the tour name is sent.
    const text = info.content === null
      ? `${info.author} nhắc bạn trong báo giá ${info.quoteCode}.\n\n${QUOTE_MENTION_NO_ACCESS}`
      : `${info.author} nhắc bạn trong báo giá ${info.quoteCode} (${info.tourName}):\n\n${info.content}\n\nMở Báo giá tour trên SmartTour để trả lời.`;
    const html = info.content === null
      ? `<p><strong>${escapeHtml(info.author)}</strong> nhắc bạn trong báo giá <strong>${escapeHtml(info.quoteCode)}</strong>.</p><p>${escapeHtml(QUOTE_MENTION_NO_ACCESS)}</p>`
      : `<p><strong>${escapeHtml(info.author)}</strong> nhắc bạn trong báo giá <strong>${escapeHtml(info.quoteCode)}</strong> (${escapeHtml(info.tourName)}):</p><blockquote style="border-left:3px solid #94a3b8;margin:0;padding:4px 12px;white-space:pre-wrap">${escapeHtml(info.content)}</blockquote><p>Mở Báo giá tour trên SmartTour để trả lời.</p>`;
    let sent = 0;
    // One email per person so staff addresses are not shared with each other.
    for (const address of to) {
      try {
        await this.mail.send({ to: [address], subject, text, html });
        sent += 1;
      } catch (error) {
        this.logger.warn(`Quote comment email failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return sent;
  }
}
