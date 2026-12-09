import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { FilesModule } from '../files/files.module';
import { MailModule } from '../mail/mail.module';
import { OrdersModule } from '../orders/orders.module';
import { QuoteCommentsService } from './quote-comments.service';
import { QuoteMediaService } from './quote-media.service';
import { QuotesController } from './quotes.controller';
import { QuotesService } from './quotes.service';

@Module({
  imports: [DatabaseModule, OrdersModule, MailModule, FilesModule],
  controllers: [QuotesController],
  providers: [QuotesService, QuoteCommentsService, QuoteMediaService],
})
export class QuotesModule {}
