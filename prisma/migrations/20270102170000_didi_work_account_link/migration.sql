ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "didiWorkUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "didiWorkLinkedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "didiWorkDepartment" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_didiWorkUserId_key" ON "User"("didiWorkUserId");

-- Tài khoản đã từng vào bằng DiDi Work coi như đã ghép, để người đang dùng không bị chặn sau khi cập nhật.
UPDATE "User" u
SET "didiWorkLinkedAt" = CURRENT_TIMESTAMP
WHERE u."didiWorkLinkedAt" IS NULL
  AND EXISTS (
    SELECT 1 FROM "AuditLog" a
    WHERE a."entity" = 'User' AND a."entityId" = u."id"
      AND a."action" IN ('LOGIN', 'CREATE') AND a."metadata"->>'via' = 'didi-work'
  );
