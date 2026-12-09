-- Receipts and payments in a foreign currency, plus a discussion thread per voucher.
ALTER TABLE "FinanceReceipt" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'VND',
ADD COLUMN "exchangeRate" DECIMAL(65,30) NOT NULL DEFAULT 1,
ADD COLUMN "foreignAmount" DECIMAL(65,30);

ALTER TABLE "FinancePayment" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'VND',
ADD COLUMN "exchangeRate" DECIMAL(65,30) NOT NULL DEFAULT 1,
ADD COLUMN "foreignAmount" DECIMAL(65,30);

CREATE TABLE "FinanceVoucherComment" (
    "id" TEXT NOT NULL,
    "voucherKind" TEXT NOT NULL,
    "voucherId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdById" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinanceVoucherComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FinanceVoucherComment_voucherKind_voucherId_createdAt_idx" ON "FinanceVoucherComment"("voucherKind", "voucherId", "createdAt");
