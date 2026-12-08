import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { MailModule } from '../mail/mail.module';
import { OrderAllotmentService } from './order-allotment-sync';
import { OrderChildrenSyncService } from './order-children-sync';
import { OrderCustomerSnapshotService } from './order-customer-snapshot';
import { OrderHoldGroupExpiryService } from './order-hold-group-expiry';
import { OrderLifecycleService } from './order-lifecycle';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [DatabaseModule, MailModule],
  controllers: [OrdersController],
  providers: [OrdersService, OrderLifecycleService, OrderChildrenSyncService, OrderAllotmentService, OrderCustomerSnapshotService, OrderHoldGroupExpiryService],
  exports: [OrdersService],
})
export class OrdersModule {}
