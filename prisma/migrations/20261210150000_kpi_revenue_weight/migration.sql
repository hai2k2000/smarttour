-- KPI score weights: share of the score that comes from revenue (the order count gets the rest).
ALTER TABLE "SalesTarget" ADD COLUMN "revenueWeight" INTEGER NOT NULL DEFAULT 70;
