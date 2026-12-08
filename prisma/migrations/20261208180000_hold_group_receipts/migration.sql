-- AlterTable
ALTER TABLE "FinanceReceiptOrder" ADD COLUMN     "holdGroupId" TEXT;

-- AlterTable
ALTER TABLE "OrderHoldGroup" ADD COLUMN     "paidAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "FinanceReceiptOrder_holdGroupId_idx" ON "FinanceReceiptOrder"("holdGroupId");

-- AddForeignKey
ALTER TABLE "FinanceReceiptOrder" ADD CONSTRAINT "FinanceReceiptOrder_holdGroupId_fkey" FOREIGN KEY ("holdGroupId") REFERENCES "OrderHoldGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
