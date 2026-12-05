ALTER TYPE "OrderType" ADD VALUE IF NOT EXISTS 'VISA_ORDER';

CREATE TYPE "VisaStatus" AS ENUM ('NEW', 'RECEIVED', 'PROCESSING', 'SUBMITTED', 'SUPPLEMENT_REQUIRED', 'AWAITING_RESULT', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED');

ALTER TABLE "Order" ADD COLUMN "visaStatus" "VisaStatus",
  ADD COLUMN "visaCountry" TEXT,
  ADD COLUMN "visaType" TEXT,
  ADD COLUMN "visaSubmittedAt" TIMESTAMP(3),
  ADD COLUMN "visaProcessingDays" INTEGER,
  ADD COLUMN "visaReturnDate" TIMESTAMP(3);

CREATE INDEX "Order_type_visaStatus_idx" ON "Order"("type", "visaStatus");
