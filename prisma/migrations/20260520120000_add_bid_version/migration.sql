-- Optimistic concurrency token on Bid. Defaults to 1 so existing rows
-- become consistent with new writes (which increment on every update).
ALTER TABLE "Bid"
ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
