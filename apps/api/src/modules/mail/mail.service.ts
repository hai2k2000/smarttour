import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';

export type MailConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  pass: string | null;
  from: string;
  replyTo: string | null;
};

/** SMTP settings from the environment; null when sending email is not set up. */
export function mailConfigFromEnv(env: NodeJS.ProcessEnv = process.env): MailConfig | null {
  const host = env.SMTP_HOST?.trim();
  const from = env.MAIL_FROM?.trim();
  if (!host || !from) return null;
  const port = Number(env.SMTP_PORT || 587);
  const secureRaw = env.SMTP_SECURE?.trim().toLowerCase();
  return {
    host,
    port: Number.isInteger(port) && port > 0 ? port : 587,
    secure: secureRaw ? secureRaw === 'true' : port === 465,
    user: env.SMTP_USER?.trim() || null,
    pass: env.SMTP_PASS || null,
    from,
    replyTo: env.MAIL_REPLY_TO?.trim() || null,
  };
}

export type MailMessage = {
  to: string[];
  cc?: string[];
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  attachments?: Array<{ filename: string; content: string | Buffer; contentType?: string }>;
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: Transporter;
  private readonly config = mailConfigFromEnv();

  isConfigured() {
    return Boolean(this.config);
  }

  async send(message: MailMessage) {
    const config = this.config;
    if (!config) throw new BadRequestException('Chưa cấu hình gửi email (SMTP_HOST, MAIL_FROM). Liên hệ quản trị hệ thống.');
    this.transporter ??= nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass ?? '' } : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    const info = await this.transporter.sendMail({
      from: config.from,
      replyTo: message.replyTo || config.replyTo || undefined,
      to: message.to,
      cc: message.cc?.length ? message.cc : undefined,
      subject: message.subject,
      html: message.html,
      text: message.text,
      attachments: message.attachments,
    });
    this.logger.log(`Email sent: ${info.messageId}`);
    return { messageId: typeof info.messageId === 'string' ? info.messageId : null };
  }
}
