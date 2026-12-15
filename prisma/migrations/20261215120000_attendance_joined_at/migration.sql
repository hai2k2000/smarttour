-- Ngày vào làm của nhân viên
ALTER TABLE "User" ADD COLUMN "joinedAt" TIMESTAMP(3);

-- Chấm công
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workDate" TEXT NOT NULL,
    "checkInAt" TIMESTAMP(3),
    "checkOutAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AttendanceRecord_userId_workDate_key" ON "AttendanceRecord"("userId", "workDate");
CREATE INDEX "AttendanceRecord_workDate_idx" ON "AttendanceRecord"("workDate");

ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Quyền xem bảng chấm công của mọi người: cấp cho vai trò quản lý người dùng
INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(existing."roleId" || ':attendance.view'), existing."roleId", 'attendance.view', now()
FROM "RolePermission" existing
WHERE existing.permission = 'auth.user.manage'
ON CONFLICT ("roleId", permission) DO NOTHING;
