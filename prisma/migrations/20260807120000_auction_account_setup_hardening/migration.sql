CREATE TYPE "AuctionAccountStatus" AS ENUM ('active', 'inactive', 'suspended');
CREATE TYPE "AuctionAccountSetupStatus" AS ENUM ('pending', 'running', 'succeeded', 'failed');

ALTER TABLE "AuctionAccount"
  ADD COLUMN "normalizedEmail" TEXT,
  ADD COLUMN "setupStatus" "AuctionAccountSetupStatus" NOT NULL DEFAULT 'pending',
  ADD COLUMN "setupAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "setupLastError" TEXT,
  ADD COLUMN "setupStartedAt" TIMESTAMP(3),
  ADD COLUMN "setupFinishedAt" TIMESTAMP(3);

ALTER TABLE "AuctionAccount"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "AuctionAccount"
  ALTER COLUMN "status" TYPE "AuctionAccountStatus"
  USING (CASE LOWER("status")
    WHEN 'active' THEN 'active'::"AuctionAccountStatus"
    WHEN 'suspended' THEN 'suspended'::"AuctionAccountStatus"
    ELSE 'inactive'::"AuctionAccountStatus"
  END);

ALTER TABLE "AuctionAccount"
  ALTER COLUMN "status" SET DEFAULT 'active';

CREATE INDEX "AuctionAccount_dealerId_platform_normalizedEmail_idx"
  ON "AuctionAccount"("dealerId", "platform", "normalizedEmail");

CREATE UNIQUE INDEX "AuctionAccount_active_identity_unique"
  ON "AuctionAccount"("dealerId", "platform", "normalizedEmail")
  WHERE "deletedAt" IS NULL AND "normalizedEmail" IS NOT NULL;