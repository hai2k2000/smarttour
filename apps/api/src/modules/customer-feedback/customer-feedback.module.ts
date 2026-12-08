import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { CustomerFeedbackController } from './customer-feedback.controller';
import { CustomerFeedbackService } from './customer-feedback.service';
import { OrderSurveyController } from './order-survey.controller';
import { OrderSurveyService } from './order-survey.service';
import { PublicSurveyController } from './public-survey.controller';

@Module({
  imports: [MailModule],
  controllers: [CustomerFeedbackController, OrderSurveyController, PublicSurveyController],
  providers: [CustomerFeedbackService, OrderSurveyService],
})
export class CustomerFeedbackModule {}
