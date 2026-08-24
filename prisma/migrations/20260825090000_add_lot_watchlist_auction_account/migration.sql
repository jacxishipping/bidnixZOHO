ALTER TABLE "LotWatchlistItem"
ADD COLUMN "auctionAccountId" UUID;

CREATE INDEX "LotWatchlistItem_auctionAccountId_idx"
ON "LotWatchlistItem"("auctionAccountId");

ALTER TABLE "LotWatchlistItem"
ADD CONSTRAINT "LotWatchlistItem_auctionAccountId_fkey"
FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id")
ON DELETE SET NULL ON UPDATE CASCADE;