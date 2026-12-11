-- Gắn phiếu thu TourKit chưa có đơn vào Order khớp DUY NHẤT theo mã (bỏ khoảng trắng, không phân biệt hoa thường).
-- Không đổi số tiền trên Order (paidAmount đã lấy từ file xuất đơn TourKit).
BEGIN;
CREATE TEMP TABLE link ON COMMIT DROP AS
WITH o AS (
  SELECT id, upper(regexp_replace("systemCode", '\s+', '', 'g')) k FROM "Order" WHERE "deletedAt" IS NULL
), u AS (
  SELECT ro.id ro_id, ro."receiptId", upper(regexp_replace(ro."tourCode", '\s+', '', 'g')) k
  FROM "FinanceReceiptOrder" ro WHERE ro."orderId" IS NULL AND coalesce(ro."tourCode", '') <> ''
)
SELECT u.ro_id, u."receiptId", (SELECT o.id FROM o WHERE o.k = u.k) order_id
FROM u WHERE (SELECT count(*) FROM o WHERE o.k = u.k) = 1;
SELECT count(*) AS links FROM link;
UPDATE "FinanceReceiptOrder" ro SET "orderId" = l.order_id FROM link l WHERE ro.id = l.ro_id;
UPDATE "FinanceCashflowEntry" c SET "orderId" = l.order_id FROM link l WHERE c."receiptId" = l."receiptId" AND c."orderId" IS NULL;
UPDATE "CustomerLedgerEntry" c SET "orderId" = l.order_id FROM link l WHERE c."receiptId" = l."receiptId" AND c."orderId" IS NULL;
COMMIT;
