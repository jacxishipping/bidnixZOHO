ALTER TABLE "Dealer"
ADD COLUMN "defaultAuctionAccountId" UUID;

CREATE INDEX "Dealer_defaultAuctionAccountId_idx" ON "Dealer"("defaultAuctionAccountId");

ALTER TABLE "Dealer"
ADD CONSTRAINT "Dealer_defaultAuctionAccountId_fkey"
FOREIGN KEY ("defaultAuctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

WITH ranked_accounts AS (
  SELECT
    aa.id,
    aa."dealerId",
    ROW_NUMBER() OVER (
      PARTITION BY aa."dealerId"
      ORDER BY aa."lastRunAt" DESC NULLS LAST, aa."updatedAt" DESC, aa."createdAt" DESC
    ) AS row_num
  FROM "AuctionAccount" aa
  WHERE aa."deletedAt" IS NULL
)
UPDATE "Dealer" d
SET "defaultAuctionAccountId" = ranked_accounts.id
FROM ranked_accounts
WHERE d.id = ranked_accounts."dealerId"
  AND ranked_accounts.row_num = 1;