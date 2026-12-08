import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { MailModule } from '../mail/mail.module';
import { OrdersModule } from '../orders/orders.module';
import { QuoteCommentsService } from './quote-comments.service';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';

@Module({
  imports: [DatabaseModule, OrdersModule, MailModule],
  controllers: [QuotesController],
  providers: [QuotesService, QuoteCommentsService],
})
export class QuotesModule {}
