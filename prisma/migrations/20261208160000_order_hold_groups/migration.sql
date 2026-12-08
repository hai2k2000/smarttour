-- CreateEnum
CREATE TYPE "OrderHoldGroupStatus" AS ENUM ('HOLDING', 'DEPOSITED', 'CONFIRMED', 'CANCELLED', 'EXPIRED');

-- AlterTable
ALTER TABLE "OrderMember" ADD COLUMN     "holdGroupId" TEXT;

-- CreateTable
CREATE TABLE "OrderHoldGroup" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "customerId" TEXT,
    "agencyName" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "adultQty" INTEGER NOT NULL DEFAULT 0,
    "childQty" INTEGER NOT NULL DEFAULT 0,
    "infantQty" INTEGER NOT NULL DEFAULT 0,
    "adultPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "childPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "infantPrice" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "surcharge" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "discount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "depositRequired" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "holdUntil" TIMESTAMP(3),
    "depositDeadline" TIMESTAMP(3),
    "status" "OrderHoldGroupStatus" NOT NULL DEFAULT 'HOLDING',
    "salesOwner" TEXT,
    "note" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderHoldGroup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderHoldGroup_orderId_status_idx" ON "OrderHoldGroup"("orderId", "status");

-- CreateIndex
CREATE INDEX "OrderHoldGroup_status_holdUntil_idx" ON "OrderHoldGroup"("status", "holdUntil");

-- CreateIndex
CREATE INDEX "OrderHoldGroup_customerId_idx" ON "OrderHoldGroup"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderHoldGroup_orderId_code_key" ON "OrderHoldGroup"("orderId", "code");

-- AddForeignKey
ALTER TABLE "OrderHoldGroup" ADD CONSTRAINT "OrderHoldGroup_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderHoldGroup" ADD CONSTRAINT "OrderHoldGroup_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderMember" ADD CONSTRAINT "OrderMember_holdGroupId_fkey" FOREIGN KEY ("holdGroupId") REFERENCES "OrderHoldGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
