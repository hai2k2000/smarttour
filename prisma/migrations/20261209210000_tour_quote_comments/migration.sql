-- Comments on tour quotes with @mentions (TourKit: bình luận báo giá).
CREATE TABLE "TourQuoteComment" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "mentionUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdById" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TourQuoteComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TourQuoteComment_quoteId_createdAt_idx" ON "TourQuoteComment"("quoteId", "createdAt");

ALTER TABLE "TourQuoteComment" ADD CONSTRAINT "TourQuoteComment_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "TourQuote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
