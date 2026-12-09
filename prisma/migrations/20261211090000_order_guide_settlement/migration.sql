-- Guide settlement per tour (TourKit: tạm ứng / thu hộ / chi hộ / trả tour).
ALTER TABLE "OrderGuide" ADD COLUMN "advanceAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;
ALTER TABLE "OrderGuide" ADD COLUMN "collectedAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;
ALTER TABLE "OrderGuide" ADD COLUMN "spentAmount" DECIMAL(65,30) NOT NULL DEFAULT 0;
ALTER TABLE "OrderGuide" ADD COLUMN "settlementStatus" TEXT;
