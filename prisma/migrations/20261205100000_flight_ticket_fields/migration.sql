CREATE TYPE "FlightTicketStatus" AS ENUM ('HOLDING', 'ISSUED', 'CHANGED', 'REFUNDED', 'CANCELLED');
ALTER TABLE "Order" ADD COLUMN "ticketType" TEXT;
ALTER TABLE "Order" ADD COLUMN "ticketStatus" "FlightTicketStatus";
