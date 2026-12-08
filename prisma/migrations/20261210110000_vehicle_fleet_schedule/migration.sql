-- CreateEnum
CREATE TYPE "VehicleScheduleStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'COMPLETED');

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL,
    "plateNumber" TEXT NOT NULL,
    "name" TEXT,
    "vehicleType" TEXT,
    "seats" INTEGER NOT NULL,
    "ownership" TEXT NOT NULL DEFAULT 'OWNED',
    "ownerName" TEXT,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "registrationExpiry" TIMESTAMP(3),
    "insuranceExpiry" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleSchedule" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT,
    "orderId" TEXT,
    "title" TEXT NOT NULL,
    "route" TEXT,
    "pickupPlace" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "passengers" INTEGER,
    "driverName" TEXT,
    "driverPhone" TEXT,
    "revenue" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "cost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "status" "VehicleScheduleStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT,
    "requestedBy" TEXT,
    "approvedById" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VehicleSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plateNumber_key" ON "Vehicle"("plateNumber");

-- CreateIndex
CREATE INDEX "Vehicle_isActive_idx" ON "Vehicle"("isActive");

-- CreateIndex
CREATE INDEX "VehicleSchedule_vehicleId_startAt_endAt_idx" ON "VehicleSchedule"("vehicleId", "startAt", "endAt");

-- CreateIndex
CREATE INDEX "VehicleSchedule_status_startAt_idx" ON "VehicleSchedule"("status", "startAt");

-- CreateIndex
CREATE INDEX "VehicleSchedule_orderId_idx" ON "VehicleSchedule"("orderId");

-- AddForeignKey
ALTER TABLE "VehicleSchedule" ADD CONSTRAINT "VehicleSchedule_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleSchedule" ADD CONSTRAINT "VehicleSchedule_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Vehicle permissions: view for anyone who sees orders or guides, requests for order makers,
-- fleet management for operators (guide.manage); approval starts with super admins only.
INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(existing."roleId" || ':vehicle.view'), existing."roleId", 'vehicle.view', now()
FROM "RolePermission" existing
WHERE existing.permission = 'order.view'
ON CONFLICT ("roleId", permission) DO NOTHING;

INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(existing."roleId" || ':vehicle.view'), existing."roleId", 'vehicle.view', now()
FROM "RolePermission" existing
WHERE existing.permission = 'guide.view'
ON CONFLICT ("roleId", permission) DO NOTHING;

INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(existing."roleId" || ':vehicle.request'), existing."roleId", 'vehicle.request', now()
FROM "RolePermission" existing
WHERE existing.permission = 'order.manage'
ON CONFLICT ("roleId", permission) DO NOTHING;

INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(existing."roleId" || ':vehicle.manage'), existing."roleId", 'vehicle.manage', now()
FROM "RolePermission" existing
WHERE existing.permission = 'guide.manage'
ON CONFLICT ("roleId", permission) DO NOTHING;

INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(r.id || ':vehicle.approve'), r.id, 'vehicle.approve', now()
FROM "Role" r
WHERE r.code = 'super_admin'
ON CONFLICT ("roleId", permission) DO NOTHING;
