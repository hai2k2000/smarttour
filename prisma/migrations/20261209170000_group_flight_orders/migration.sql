-- Group flight orders (vé máy bay đoàn): seats held with an airline, with deposit, name and ticketing deadlines.
ALTER TYPE "OrderType" ADD VALUE 'GROUP_FLIGHT';

ALTER TABLE "Order" ADD COLUMN "airline" TEXT,
ADD COLUMN "depositAmount" DECIMAL(18,2),
ADD COLUMN "depositDeadline" TIMESTAMP(3),
ADD COLUMN "nameDeadline" TIMESTAMP(3),
ADD COLUMN "ticketDeadline" TIMESTAMP(3);

ALTER TABLE "OrderMember" ADD COLUMN "ticketNumber" TEXT;
