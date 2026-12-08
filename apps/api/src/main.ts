import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { assertSecureRuntimeConfig, configuredCorsOrigins, smartTourEnvironment } from './config/runtime-env';
import { createCorrelationIdMiddleware } from './correlation-id.middleware';
import { HttpErrorResponseFilter } from './http-error-response.filter';
import { RequestLoggingInterceptor } from './request-logging.interceptor';
import { validationExceptionFactory } from './validation-exception.factory';

type Middleware = (req: unknown, res: unknown, next: () => void) => void;
// express ships with @nestjs/platform-express; typed loosely to avoid a separate @types/express dependency.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const expressJson = (require('express') as { json(options: { limit: string }): Middleware }).json;

async function bootstrap() {
  assertSecureRuntimeConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.disable('x-powered-by');
  const corsOrigins = configuredCorsOrigins();
  app.setGlobalPrefix('api');
  // Emailing an order document posts the rendered document (up to ~2 MB); every other route keeps the 100 kB default.
  const largeJson = expressJson({ limit: '3mb' });
  app.use('/api/orders/:type/:id/emails', (req: unknown, res: unknown, next: () => void) => largeJson(req, res, next));
  app.use(createCorrelationIdMiddleware());
  app.enableCors({
    credentials: true,
    origin: corsOrigins.length ? corsOrigins : smartTourEnvironment() === 'development',
  });
  app.useGlobalFilters(new HttpErrorResponseFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: validationExceptionFactory }));

  const enableSwagger = process.env.SMARTTOUR_ENABLE_SWAGGER === 'true' || smartTourEnvironment() === 'development';
  if (enableSwagger) {
    const config = new DocumentBuilder()
      .setTitle('SmartTour API')
      .setDescription('Travel operations ERP API')
      .setVersion('0.1.0')
      .addTag('tour-programs', 'Quản lý tour mẫu và tạo các ngày lịch trình thuộc tour mẫu.')
      .addTag('tour-itinerary-days', 'Cập nhật hoặc xóa ngày lịch trình là sub-resource của tour mẫu.')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('docs', app, document);
  }

  await app.listen(process.env.PORT ? Number(process.env.PORT) : 4000, '0.0.0.0');
}

bootstrap();
