CREATE UNIQUE INDEX "Tour_orderId_live_key" ON "Tour"("orderId") WHERE "orderId" IS NOT NULL AND "deletedAt" IS NULL;

ALTER TABLE "OrderPaymentInstallment" ADD COLUMN "receiptId" TEXT;
ALTER TABLE "OrderPaymentInstallment" ADD CONSTRAINT "OrderPaymentInstallment_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "FinanceReceipt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "OrderPaymentInstallment_receiptId_idx" ON "OrderPaymentInstallment"("receiptId");
