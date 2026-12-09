-- Split of an order's profit among staff.
CREATE TABLE "OrderProfitShare" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "percent" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "OrderProfitShare_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderProfitShare_orderId_idx" ON "OrderProfitShare"("orderId");
ALTER TABLE "OrderProfitShare" ADD CONSTRAINT "OrderProfitShare_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
