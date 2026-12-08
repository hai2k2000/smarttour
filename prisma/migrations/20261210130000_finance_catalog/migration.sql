-- CreateTable
CREATE TABLE "FinanceCatalogItem" (
    "kind" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceCatalogItem_pkey" PRIMARY KEY ("kind","code")
);

