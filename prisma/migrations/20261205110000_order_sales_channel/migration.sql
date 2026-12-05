CREATE TYPE "SalesChannel" AS ENUM ('ONLINE', 'OFFLINE');
ALTER TABLE "Order" ADD COLUMN "salesChannel" "SalesChannel";
CREATE INDEX "Order_salesChannel_idx" ON "Order"("salesChannel");
