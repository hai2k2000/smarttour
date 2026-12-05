CREATE TABLE "SalesTarget" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "targetName" TEXT NOT NULL,
    "revenueTarget" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "orderTarget" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SalesTarget_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesTarget_period_scope_targetName_key" ON "SalesTarget"("period", "scope", "targetName");
CREATE INDEX "SalesTarget_period_scope_idx" ON "SalesTarget"("period", "scope");
WITH role_permissions(code, permission) AS (VALUES ('super_admin', 'kpi.manage'))
INSERT INTO "RolePermission" (id, "roleId", permission, "createdAt")
SELECT md5(r.id || ':' || rp.permission), r.id, rp.permission, now()
FROM role_permissions rp JOIN "Role" r ON r.code = rp.code
ON CONFLICT ("roleId", permission) DO NOTHING;