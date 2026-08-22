ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'saved_search_created';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'saved_search_updated';
ALTER TYPE "ActivityEventType" ADD VALUE IF NOT EXISTS 'saved_search_removed';

ALTER TABLE "SavedSearch" ALTER COLUMN "brokerId" DROP NOT NULL;
ALTER TABLE "SavedSearch" ADD COLUMN "customerId" UUID;

ALTER TABLE "SavedSearch"
  ADD CONSTRAINT "SavedSearch_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "SavedSearch_customerId_idx" ON "SavedSearch"("customerId");