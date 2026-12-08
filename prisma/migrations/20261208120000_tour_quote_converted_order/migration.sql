-- AlterTable
ALTER TABLE "TourQuote" ADD COLUMN     "convertedOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TourQuote_convertedOrderId_key" ON "TourQuote"("convertedOrderId");

-- AddForeignKey
ALTER TABLE "TourQuote" ADD CONSTRAINT "TourQuote_convertedOrderId_fkey" FOREIGN KEY ("convertedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
