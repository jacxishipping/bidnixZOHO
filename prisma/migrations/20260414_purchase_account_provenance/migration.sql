ALTER TABLE "Purchase"
ADD COLUMN "auctionAccountId" UUID;

CREATE INDEX "Purchase_auctionAccountId_idx" ON "Purchase"("auctionAccountId");

ALTER TABLE "Purchase"
ADD CONSTRAINT "Purchase_auctionAccountId_fkey"
FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;