import { Injectable } from '@nestjs/common';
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

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCompany() {
    const found = await this.prisma.companySetting.findUnique({ where: { id: COMPANY_ID } });
    // The guide sign-up token is managed on the guide list (guide.manage), not shown with company info.
    const row = found ? (({ guideRegistrationToken: _token, ...rest }) => rest)(found) : null;
    return row ?? { id: COMPANY_ID, ...Object.fromEntries(COMPANY_FIELDS.map((field) => [field, null])), updatedBy: null, updatedAt: null };
  }

  updateCompany(dto: UpdateCompanySettingDto, user?: RequestUser) {
    const data: Record<string, string | null> = {};
    for (const field of COMPANY_FIELDS) {
      const value = dto[field];
      if (value !== undefined) data[field] = value.trim() || null;
    }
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
}
