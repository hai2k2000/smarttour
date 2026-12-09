-- File attached to a sales opportunity.
ALTER TABLE "CustomerOpportunity" ADD COLUMN "attachmentName" TEXT,
ADD COLUMN "attachmentUrl" TEXT;
