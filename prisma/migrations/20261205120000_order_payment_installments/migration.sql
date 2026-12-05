CREATE TYPE "PaymentInstallmentStatus" AS ENUM ('WAITING', 'REMINDED', 'PAID', 'CANCELLED');

CREATE TABLE "OrderPaymentInstallment" (
  "id" TEXT NOT NULL, "orderId" TEXT NOT NULL, "label" TEXT NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL, "dueAt" TIMESTAMP(3) NOT NULL,
  "status" "PaymentInstallmentStatus" NOT NULL DEFAULT 'WAITING',
  "remindedAt" TIMESTAMP(3), "paidAt" TIMESTAMP(3), "owner" TEXT, "note" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrderPaymentInstallment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderPaymentInstallment_orderId_idx" ON "OrderPaymentInstallment"("orderId");
CREATE INDEX "OrderPaymentInstallment_status_dueAt_idx" ON "OrderPaymentInstallment"("status", "dueAt");
ALTER TABLE "OrderPaymentInstallment" ADD CONSTRAINT "OrderPaymentInstallment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
