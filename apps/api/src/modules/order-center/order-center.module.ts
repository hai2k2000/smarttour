import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { OrderCenterController } from './order-center.controller';
import { OrderCenterService } from './order-center.service';
import { PublicDeparturesController } from './public-departures.controller';
import { PublicDeparturesService } from './public-departures.service';

@Module({
  imports: [DatabaseModule],
  controllers: [OrderCenterController, PublicDeparturesController],
  providers: [OrderCenterService, PublicDeparturesService],
})
export class OrderCenterModule {}
