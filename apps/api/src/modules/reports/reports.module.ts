import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { KpiController } from './kpi.controller';
import { KpiService } from './kpi.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ReportsController, KpiController],
  providers: [ReportsService, KpiService],
})
export class ReportsModule {}
