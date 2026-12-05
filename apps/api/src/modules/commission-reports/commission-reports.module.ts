import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommissionReportsController } from './commission-reports.controller';
import { CommissionRulesController } from './commission-rules.controller';
import { CommissionReportsService } from './commission-reports.service';
import { CommissionRulesService } from './commission-rules.service';

@Module({
  imports: [DatabaseModule],
  controllers: [CommissionReportsController, CommissionRulesController],
  providers: [CommissionReportsService, CommissionRulesService],
})
export class CommissionReportsModule {}
