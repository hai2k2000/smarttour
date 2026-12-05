CREATE TYPE "FeedbackStatus" AS ENUM ('PENDING', 'RATED');
CREATE TABLE "OrderFeedback" ("id" TEXT NOT NULL, "orderId" TEXT NOT NULL, "customerId" TEXT, "memberName" TEXT NOT NULL, "phone" TEXT, "score" INTEGER, "comment" TEXT, "channel" TEXT, "status" "FeedbackStatus" NOT NULL DEFAULT 'PENDING', "careOwner" TEXT, "ratedAt" TIMESTAMP(3), "createdBy" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "OrderFeedback_pkey" PRIMARY KEY ("id"));
CREATE INDEX "OrderFeedback_orderId_idx" ON "OrderFeedback"("orderId");
CREATE INDEX "OrderFeedback_status_idx" ON "OrderFeedback"("status");
CREATE INDEX "OrderFeedback_customerId_idx" ON "OrderFeedback"("customerId");
ALTER TABLE "OrderFeedback" ADD CONSTRAINT "OrderFeedback_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderFeedback" ADD CONSTRAINT "OrderFeedback_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
