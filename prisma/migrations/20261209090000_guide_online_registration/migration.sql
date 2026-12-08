-- Public guide sign-up link (TourKit: link đăng ký HDV online, chờ duyệt).
ALTER TABLE "CompanySetting" ADD COLUMN "guideRegistrationToken" TEXT;
CREATE UNIQUE INDEX "CompanySetting_guideRegistrationToken_key" ON "CompanySetting"("guideRegistrationToken");
ALTER TABLE "GuideProfile" ADD COLUMN "source" TEXT;
