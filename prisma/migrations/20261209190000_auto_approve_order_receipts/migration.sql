-- Optional auto-approval of receipts created from an order (TourKit: tự động duyệt phiếu sinh từ đơn).
ALTER TABLE "CompanySetting" ADD COLUMN "autoApproveOrderReceipts" BOOLEAN NOT NULL DEFAULT false;
