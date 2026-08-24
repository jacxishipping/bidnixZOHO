ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'bid_approval_requested';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'invoice_due';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'auction_sync_failed';

CREATE TABLE "NotificationPreference" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "bidEvents" BOOLEAN NOT NULL DEFAULT true,
  "saleChanges" BOOLEAN NOT NULL DEFAULT true,
  "approvalRequests" BOOLEAN NOT NULL DEFAULT true,
  "paymentDue" BOOLEAN NOT NULL DEFAULT true,
  "syncFailures" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "NotificationPreference_userId_key" ON "NotificationPreference"("userId");

ALTER TABLE "NotificationPreference"
ADD CONSTRAINT "NotificationPreference_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;