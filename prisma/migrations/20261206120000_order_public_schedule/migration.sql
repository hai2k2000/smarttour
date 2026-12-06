ALTER TABLE "Order" ADD COLUMN "publicSchedule" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "publicPrice" DECIMAL(18,2);

CREATE INDEX "Order_publicSchedule_startDate_idx" ON "Order"("publicSchedule", "startDate");
