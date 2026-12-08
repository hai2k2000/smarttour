import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { OrdersModule } from '../orders/orders.module';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';

@Module({
  imports: [DatabaseModule, OrdersModule],
  controllers: [QuotesController],
  providers: [QuotesService],
})
export class QuotesModule {}
