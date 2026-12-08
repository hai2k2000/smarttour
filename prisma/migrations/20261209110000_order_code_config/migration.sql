-- Order code pattern per order type (TourKit: cấu trúc mã đơn). No rows = built-in defaults.
CREATE TABLE "OrderCodeConfig" (
    "type" "OrderType" NOT NULL,
    "pattern" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderCodeConfig_pkey" PRIMARY KEY ("type")
);
