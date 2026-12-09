-- Tour quote operation brief and photo gallery.
ALTER TABLE "TourQuote" ADD COLUMN "guideRequirement" TEXT,
ADD COLUMN "giftNote" TEXT,
ADD COLUMN "handoverDocs" TEXT,
ADD COLUMN "surveyQuestions" TEXT;

CREATE TABLE "TourQuoteImage" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "caption" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TourQuoteImage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TourQuoteImage_quoteId_sortOrder_idx" ON "TourQuoteImage"("quoteId", "sortOrder");
ALTER TABLE "TourQuoteImage" ADD CONSTRAINT "TourQuoteImage_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "TourQuote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
