import { Module } from '@nestjs/common';
import { PaymentRemindersController } from './payment-reminders.controller';
import { PaymentRemindersService } from './payment-reminders.service';
@Module({ controllers: [PaymentRemindersController], providers: [PaymentRemindersService] })
export class PaymentRemindersModule {}
