-- Default terms per order type (TourKit: điều khoản mặc định theo loại đơn).
CREATE TABLE "OrderTermTemplate" (
    "type" "OrderType" NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'VN',
    "terms" TEXT,
    "notes" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderTermTemplate_pkey" PRIMARY KEY ("type","language")
);
