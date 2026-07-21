-- User lifecycle and MFA state.
CREATE TYPE "UserStatus" AS ENUM ('active', 'suspended', 'archived');
CREATE TYPE "EmailOutboxStatus" AS ENUM ('pending', 'sending', 'sent', 'failed');

ALTER TABLE "User"
  ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'active',
  ADD COLUMN "forcePasswordChangeAt" TIMESTAMP(3),
  ADD COLUMN "mfaSecret" TEXT,
  ADD COLUMN "mfaPendingSecret" TEXT,
  ADD COLUMN "mfaEnabledAt" TIMESTAMP(3),
  ADD COLUMN "mfaRecoveryCodeHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX "User_status_idx" ON "User"("status");

ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'user_updated';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'password_reset_by_admin';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'email_verification_issued';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'user_suspended';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'user_reactivated';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'user_archived';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'mfa_enabled';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'mfa_disabled';

CREATE TABLE "EmailOutbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID,
  "to" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "html" TEXT NOT NULL,
  "status" "EmailOutboxStatus" NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EmailOutbox_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "EmailOutbox_status_availableAt_idx" ON "EmailOutbox"("status", "availableAt");
CREATE INDEX "EmailOutbox_userId_idx" ON "EmailOutbox"("userId");
CREATE INDEX "EmailOutbox_createdAt_idx" ON "EmailOutbox"("createdAt");

-- One active assignment per account and assignee prevents racing duplicate grants.
CREATE UNIQUE INDEX "AuctionAccountAccessGrant_active_broker_unique"
  ON "AuctionAccountAccessGrant"("auctionAccountId", "brokerId")
  WHERE "status" = 'active' AND "brokerId" IS NOT NULL;
CREATE UNIQUE INDEX "AuctionAccountAccessGrant_active_customer_unique"
  ON "AuctionAccountAccessGrant"("auctionAccountId", "customerId")
  WHERE "status" = 'active' AND "customerId" IS NOT NULL;

-- A grant must remain within the auction account's dealership.
CREATE OR REPLACE FUNCTION enforce_auction_grant_dealer_match()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "AuctionAccount"
    WHERE "id" = NEW."auctionAccountId" AND "dealerId" = NEW."dealerId"
  ) THEN
    RAISE EXCEPTION 'Auction account access grant dealer must match the auction account dealer';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER auction_grant_dealer_match
  BEFORE INSERT OR UPDATE OF "auctionAccountId", "dealerId"
  ON "AuctionAccountAccessGrant"
  FOR EACH ROW EXECUTE FUNCTION enforce_auction_grant_dealer_match();