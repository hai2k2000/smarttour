import { Module } from '@nestjs/common';
import { PublicCompanyController } from './public-company.controller';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({ controllers: [SettingsController, PublicCompanyController], providers: [SettingsService] })
export class SettingsModule {}
