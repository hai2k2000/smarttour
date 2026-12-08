-- CreateEnum
CREATE TYPE "OutboundEmailStatus" AS ENUM ('SENT', 'FAILED');

-- CreateTable
CREATE TABLE "OutboundEmail" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "documentKind" TEXT,
    "toEmails" TEXT[],
    "ccEmails" TEXT[],
    "subject" TEXT NOT NULL,
    "fileName" TEXT,
    "status" "OutboundEmailStatus" NOT NULL,
    "error" TEXT,
    "messageId" TEXT,
    "sentById" TEXT,
    "sentByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboundEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OutboundEmail_entityType_entityId_createdAt_idx" ON "OutboundEmail"("entityType", "entityId", "createdAt");
