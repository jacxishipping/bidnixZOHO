ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'impersonation_started';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'impersonation_stopped';

ALTER TABLE "RefreshToken"
ADD COLUMN IF NOT EXISTS "impersonatedByUserId" UUID,
ADD COLUMN IF NOT EXISTS "supportReason" TEXT;

CREATE INDEX IF NOT EXISTS "RefreshToken_impersonatedByUserId_idx" ON "RefreshToken"("impersonatedByUserId");