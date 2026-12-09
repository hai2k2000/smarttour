import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderType } from '@prisma/client';
import { DEFAULT_ORDER_CODE_PATTERNS, orderCodePatternError, renderOrderCode } from '../orders/order-codes';
import { EmailTemplateDto, ORDER_TERM_LANGUAGES, UpdateFinanceCatalogDto, UpdateOrderCodeSettingsDto, UpdateOrderTermTemplatesDto } from './dto/order-code-setting.dto';
import { financeCatalogError, mergeFinanceCatalog } from './finance-catalog';
import { ORDER_TYPES } from '../orders/orders.service';
import { PrismaService } from '../../database/prisma.service';
import { RequestUser } from '../auth/data-scope';
import { UpdateCompanySettingDto } from './dto/company-setting.dto';

const COMPANY_ID = 'default';
export const COMPANY_FIELDS = [
  'name', 'legalName', 'licenseNumber', 'taxCode', 'representative', 'representativeTitle', 'address', 'phone',
  'email', 'website', 'bankAccount', 'branchAddress', 'branchPhone', 'logoUrl',
] as const;
// Only what a customer may see; tax code, bank account and representative stay internal.
export const PUBLIC_COMPANY_FIELDS = ['name', 'address', 'phone', 'email', 'website', 'logoUrl'] as const;

export const EMAIL_TEMPLATE_MAX = 100;

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCompany() {
    const found = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID } });
    // The guide sign-up token is managed on the guide list (guide.manage), not shown with company info.
    const row = found ? (({ guideRegistrationToken: _token, ...rest }) => rest)(found) : null;
    return row ?? { id: COMPANY_ID, ...Object.fromEntries(COMPANY_FIELDS.map((field) => [field, null])), autoApproveOrderReceipts: false, autoSendSurveys: false, updatedBy: null, updatedAt: null };
  }

  updateCompany(dto: UpdateCompanySettingDto, user?: RequestUser) {
    const data: Record<string, string | boolean | null> = {};
    for (const field of COMPANY_FIELDS) {
      const value = dto[field];
      if (value !== undefined) data[field] = value.trim() || null;
    }
    if (dto.autoApproveOrderReceipts !== undefined) data.autoApproveOrderReceipts = dto.autoApproveOrderReceipts;
    if (dto.autoSendSurveys !== undefined) data.autoSendSurveys = dto.autoSendSurveys;
    data.updatedBy = user?.email ?? user?.id ?? null;
    return this.prisma.companySetting
      .upsert({ where: { id: COMPANY_ID }, create: { id: COMPANY_ID, ...data }, update: data })
      .then(({ guideRegistrationToken: _token, ...rest }) => rest);
  }

  async getPublicCompany() {
    const select = Object.fromEntries(PUBLIC_COMPANY_FIELDS.map((field) => [field, true])) as Record<(typeof PUBLIC_COMPANY_FIELDS)[number], true>;
    const row = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID }, select });
    return row ?? Object.fromEntries(PUBLIC_COMPANY_FIELDS.map((field) => [field, null]));
  }

  async getOrderCodes() {
    const rows = await this.prisma.orderCodeConfig.findMany({ select: { type: true, pattern: true, updatedAt: true } });
    const saved = new Map(rows.map((row) => [row.type, row]));
    const now = new Date();
    return (Object.keys(DEFAULT_ORDER_CODE_PATTERNS) as OrderType[]).map((type) => {
      const pattern = saved.get(type)?.pattern || DEFAULT_ORDER_CODE_PATTERNS[type];
      return { type, pattern, defaultPattern: DEFAULT_ORDER_CODE_PATTERNS[type], isDefault: !saved.has(type), example: renderOrderCode(pattern, now, 1) };
    });
  }

  async updateOrderCodes(dto: UpdateOrderCodeSettingsDto, user?: RequestUser) {
    const errors = dto.items.flatMap((item) => {
      const pattern = item.pattern.trim();
      const error = pattern ? orderCodePatternError(pattern) : null;
      return error ? [`${item.type}: ${error}`] : [];
    });
    if (errors.length) throw new BadRequestException(errors);
    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        const pattern = item.pattern.trim();
        if (!pattern || pattern === DEFAULT_ORDER_CODE_PATTERNS[item.type]) await tx.orderCodeConfig.deleteMany({ where: { type: item.type } });
        else await tx.orderCodeConfig.upsert({ where: { type: item.type }, create: { type: item.type, pattern, updatedBy: user?.id ?? null }, update: { pattern, updatedBy: user?.id ?? null } });
      }
    });
    return this.getOrderCodes();
  }

  async getOrderTermTemplates() {
    const rows = await this.prisma.orderTermTemplate.findMany({ select: { type: true, language: true, terms: true, notes: true } });
    return (Object.keys(DEFAULT_ORDER_CODE_PATTERNS) as OrderType[]).flatMap((type) =>
      ORDER_TERM_LANGUAGES.map((language) => {
        const row = rows.find((item) => item.type === type && item.language === language);
        return { type, language, terms: row?.terms ?? '', notes: row?.notes ?? '' };
      }),
    );
  }

  /** Terms to prefill on a new order of this type; only languages with content. */
  async orderTermTemplatesFor(typePath: string) {
    const type = ORDER_TYPES[typePath];
    if (!type) throw new NotFoundException('Không tìm thấy loại đơn');
    const rows = await this.prisma.orderTermTemplate.findMany({ where: { type }, select: { language: true, terms: true, notes: true } });
    return ORDER_TERM_LANGUAGES.flatMap((language) => rows.filter((row) => row.language === language && (row.terms || row.notes)).map((row) => ({ language, terms: row.terms ?? '', notes: row.notes ?? '' })));
  }

  async updateOrderTermTemplates(dto: UpdateOrderTermTemplatesDto, user?: RequestUser) {
    await this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        const terms = item.terms.trim() || null;
        const notes = item.notes.trim() || null;
        const key = { type_language: { type: item.type, language: item.language } };
        if (!terms && !notes) await tx.orderTermTemplate.deleteMany({ where: { type: item.type, language: item.language } });
        else await tx.orderTermTemplate.upsert({ where: key, create: { type: item.type, language: item.language, terms, notes, updatedBy: user?.id ?? null }, update: { terms, notes, updatedBy: user?.id ?? null } });
      }
    });
    return this.getOrderTermTemplates();
  }

  async getFinanceCatalog() {
    const rows = await this.prisma.financeCatalogItem.findMany({ select: { kind: true, code: true, label: true, active: true } });
    return mergeFinanceCatalog(rows);
  }

  async updateFinanceCatalog(dto: UpdateFinanceCatalogDto, user?: RequestUser) {
    const items = dto.items.map((item) => ({ kind: item.kind, code: item.code, label: item.label?.trim() || null, active: item.active }));
    const current = await this.getFinanceCatalog();
    const proposed = current.map((entry) => items.find((item) => item.kind === entry.kind && item.code === entry.code) ?? { kind: entry.kind, code: entry.code, label: entry.label === entry.defaultLabel ? null : entry.label, active: entry.active });
    const error = financeCatalogError([...proposed, ...items.filter((item) => !current.some((entry) => entry.kind === item.kind && entry.code === item.code))]);
    if (error) throw new BadRequestException(error);
    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const defaultLabel = current.find((entry) => entry.kind === item.kind && entry.code === item.code)?.defaultLabel;
        const label = item.label && item.label !== defaultLabel ? item.label : null;
        if (!label && item.active) await tx.financeCatalogItem.deleteMany({ where: { kind: item.kind, code: item.code } });
        else await tx.financeCatalogItem.upsert({ where: { kind_code: { kind: item.kind, code: item.code } }, create: { kind: item.kind, code: item.code, label, active: item.active, updatedBy: user?.id ?? null }, update: { label, active: item.active, updatedBy: user?.id ?? null } });
      }
    });
    return this.getFinanceCatalog();
  }

  listEmailTemplates() {
    return this.prisma.emailTemplate.findMany({ orderBy: { name: 'asc' }, take: EMAIL_TEMPLATE_MAX });
  }

  async saveEmailTemplate(id: string | null, dto: EmailTemplateDto, user?: RequestUser) {
    const data = { name: dto.name.trim(), subject: dto.subject.trim(), body: dto.body.trim() };
    if (!data.name || !data.subject || !data.body) throw new BadRequestException('Nhập đủ tên mẫu, tiêu đề và nội dung');
    if (id) {
      const existing = await this.prisma.emailTemplate.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Không tìm thấy email mẫu');
      return this.prisma.emailTemplate.update({ where: { id }, data });
    }
    if ((await this.prisma.emailTemplate.count()) >= EMAIL_TEMPLATE_MAX) throw new BadRequestException(`Kho email mẫu tối đa ${EMAIL_TEMPLATE_MAX} mẫu`);
    return this.prisma.emailTemplate.create({ data: { ...data, createdBy: user?.name || user?.username || null } });
  }

  async deleteEmailTemplate(id: string) {
    const existing = await this.prisma.emailTemplate.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Không tìm thấy email mẫu');
    await this.prisma.emailTemplate.delete({ where: { id } });
    return { ok: true };
  }
}
