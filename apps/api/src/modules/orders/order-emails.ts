import { BadGatewayException, NotFoundException } from '@nestjs/common';
import { OrderType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';
import { MailService } from '../mail/mail.service';
import type { SendOrderEmailDto } from './dto/order.dto';

/** Order paperwork that can be emailed; the web renders the document and sends it as a Word attachment. */
export const ORDER_EMAIL_DOCUMENT_KINDS = [
  'tour-order',
  'payment-request',
  'supplier-booking',
  'settlement',
  'settlement-by-supplier',
  'settlement-by-service',
  'members',
  'members-short',
  'handover',
  'hold-confirmation',
  'members-by-group',
] as const;

export const ORDER_EMAIL_MAX_RECIPIENTS = 10;
export const ORDER_EMAIL_MAX_DOCUMENT_CHARS = 2_000_000;

export function escapeMailHtml(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Keeps the attachment name ASCII and ending in .doc whatever the client sent. */
export function safeAttachmentName(raw: string | undefined, fallback: string) {
  const base = String(raw || fallback)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\.doc$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return `${base || 'chung-tu'}.doc`;
}

export function uniqueEmails(values: string[] | undefined) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values ?? []) {
    const email = value.trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    result.push(email);
  }
  return result;
}

export function orderEmailBody(message: string, sender: { name: string | null; email: string | null; phone: string | null }, order: { systemCode: string; name: string }) {
  const paragraphs = message.trim() ? message.trim().replace(/\r\n?/g, '\n') : '';
  const signature = [sender.name, sender.phone, sender.email].filter(Boolean) as string[];
  const footer = `Chứng từ đơn ${order.systemCode} (${order.name}) đính kèm dạng Word.`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1f2937">
    ${paragraphs ? `<p>${escapeMailHtml(paragraphs).replaceAll('\n', '<br>')}</p>` : ''}
    <p style="color:#475569">${escapeMailHtml(footer)}</p>
    ${signature.length ? `<p style="margin-top:18px">--<br>${signature.map(escapeMailHtml).join('<br>')}</p>` : ''}
  </div>`;
  const text = [paragraphs, footer, signature.length ? `--\n${signature.join('\n')}` : ''].filter(Boolean).join('\n\n');
  return { html, text };
}

async function findScopedOrder(prisma: PrismaService, type: OrderType, id: string, user?: RequestUser) {
  const order = await prisma.order.findFirst({
    where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ id, type, deletedAt: null }, user),
    select: { id: true, systemCode: true, name: true },
  });
  if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
  return order;
}

export async function listOrderEmails(prisma: PrismaService, mail: MailService, type: OrderType, id: string, user?: RequestUser) {
  const order = await findScopedOrder(prisma, type, id, user);
  const rows = await prisma.outboundEmail.findMany({
    where: { entityType: 'ORDER', entityId: order.id },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { id: true, documentKind: true, toEmails: true, ccEmails: true, subject: true, fileName: true, status: true, error: true, sentByName: true, createdAt: true },
  });
  return { configured: mail.isConfigured(), rows };
}

export async function sendOrderEmail(prisma: PrismaService, mail: MailService, type: OrderType, id: string, dto: SendOrderEmailDto, user?: RequestUser) {
  const order = await findScopedOrder(prisma, type, id, user);
  const to = uniqueEmails(dto.to);
  const cc = uniqueEmails(dto.cc).filter((email) => !to.some((entry) => entry.toLowerCase() === email.toLowerCase()));
  const fileName = safeAttachmentName(dto.fileName, `${order.systemCode}-${dto.documentKind}`);
  const body = orderEmailBody(dto.message ?? '', { name: user?.name ?? null, email: user?.email ?? null, phone: user?.phone ?? null }, order);
  const base = {
    entityType: 'ORDER',
    entityId: order.id,
    documentKind: dto.documentKind,
    toEmails: to,
    ccEmails: cc,
    subject: dto.subject.trim(),
    fileName,
    sentById: user?.id ?? null,
    sentByName: user?.name ?? null,
  };
  try {
    const result = await mail.send({
      to,
      cc,
      replyTo: user?.email ?? null,
      subject: base.subject,
      html: body.html,
      text: body.text,
      attachments: [{ filename: fileName, content: `﻿${dto.documentHtml}`, contentType: 'application/msword; charset=utf-8' }],
    });
    const row = await prisma.outboundEmail.create({ data: { ...base, status: 'SENT', messageId: result.messageId } });
    await prisma.orderLog.create({ data: { orderId: order.id, userId: user?.id, action: 'EMAIL_SENT', newValue: { emailId: row.id, documentKind: dto.documentKind, to, cc, subject: base.subject } } });
    return { id: row.id, status: row.status, createdAt: row.createdAt };
  } catch (error) {
    if (!mail.isConfigured()) throw error;
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Lỗi không xác định';
    await prisma.outboundEmail.create({ data: { ...base, status: 'FAILED', error: message } });
    throw new BadGatewayException(`Không gửi được email: ${message}`);
  }
}
