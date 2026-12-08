-- CreateEnum
CREATE TYPE "HotelBookingStage" AS ENUM ('QUOTA_HOLD', 'BOOKING', 'BOOKED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "BookingApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "bookingApprovalStatus" "BookingApprovalStatus",
ADD COLUMN     "bookingApprovedAt" TIMESTAMP(3),
ADD COLUMN     "bookingApprovedBy" TEXT,
ADD COLUMN     "bookingRejectReason" TEXT,
ADD COLUMN     "hotelStage" "HotelBookingStage";

-- Existing hotel bookings keep counting in reports: treat them as already approved.
UPDATE "Order"
SET "bookingApprovalStatus" = 'APPROVED',
    "hotelStage" = CASE WHEN "status" IN ('COMPLETED', 'SETTLED') THEN 'COMPLETED'::"HotelBookingStage" ELSE 'BOOKED'::"HotelBookingStage" END
WHERE "type" = 'HOTEL_BOOKING';

-- Grant the new approval permission to super admins.
INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(r.id || ':order.booking.approve'), r.id, 'order.booking.approve', now()
FROM "Role" r
WHERE r.code = 'super_admin'
ON CONFLICT ("roleId", permission) DO NOTHING;
