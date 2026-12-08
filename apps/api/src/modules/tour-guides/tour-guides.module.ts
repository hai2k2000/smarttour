import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { FilesModule } from '../files/files.module';
import { TourGuidesController } from './tour-guides.controller';
import { TourGuidesService } from './tour-guides.service';
import { GuideRegistrationService } from './guide-registration.service';
import { PublicGuideRegistrationController } from './public-guide-registration.controller';

@Module({
  imports: [DatabaseModule, FilesModule],
  controllers: [TourGuidesController, PublicGuideRegistrationController],
  providers: [TourGuidesService, GuideRegistrationService],
})
export class TourGuidesModule {}
