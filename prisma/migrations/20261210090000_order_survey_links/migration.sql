-- Customer survey link per order (/khao-sat/<token>), optionally emailed after the tour ends.
ALTER TABLE "CompanySetting" ADD COLUMN "autoSendSurveys" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Order" ADD COLUMN "surveySentAt" TIMESTAMP(3),
ADD COLUMN "surveyToken" TEXT;

CREATE UNIQUE INDEX "Order_surveyToken_key" ON "Order"("surveyToken");
