import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/permissions.decorator';
import { SettingsService } from './settings.service';

// Customer-facing company contact for the public departure page; no login.
@ApiTags('public')
@Public()
@Controller('public/company')
export class PublicCompanyController {
  constructor(private readonly service: SettingsService) {}

  @Get()
  get() {
    return this.service.getPublicCompany();
  }
}
