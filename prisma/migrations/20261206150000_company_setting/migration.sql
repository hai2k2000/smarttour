-- CreateTable
CREATE TABLE "CompanySetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "name" TEXT,
    "legalName" TEXT,
    "licenseNumber" TEXT,
    "taxCode" TEXT,
    "representative" TEXT,
    "representativeTitle" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "bankAccount" TEXT,
    "branchAddress" TEXT,
    "branchPhone" TEXT,
    "logoUrl" TEXT,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanySetting_pkey" PRIMARY KEY ("id")
);
