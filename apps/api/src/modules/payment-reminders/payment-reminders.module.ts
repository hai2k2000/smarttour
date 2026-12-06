import { Module } from '@nestjs/common';
import { FinanceModule } from '../finance/finance.module';
import { PaymentRemindersController } from './payment-reminders.controller';
import { PaymentRemindersService } from './payment-reminders.service';
@Module({ imports: [FinanceModule], controllers: [PaymentRemindersController], providers: [PaymentRemindersService] })
export class PaymentRemindersModule {}
