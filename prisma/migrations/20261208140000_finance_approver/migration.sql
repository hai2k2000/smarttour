-- AlterTable
ALTER TABLE "FinancePayment" ADD COLUMN     "approverId" TEXT;

-- AlterTable
ALTER TABLE "FinanceReceipt" ADD COLUMN     "approverId" TEXT;

-- CreateIndex
CREATE INDEX "FinancePayment_approverId_approvalStatus_idx" ON "FinancePayment"("approverId", "approvalStatus");

-- CreateIndex
CREATE INDEX "FinanceReceipt_approverId_approvalStatus_idx" ON "FinanceReceipt"("approverId", "approvalStatus");

-- AddForeignKey
ALTER TABLE "FinanceReceipt" ADD CONSTRAINT "FinanceReceipt_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancePayment" ADD CONSTRAINT "FinancePayment_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
