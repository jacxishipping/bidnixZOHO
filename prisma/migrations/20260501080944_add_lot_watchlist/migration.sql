-- CreateTable
CREATE TABLE "LotWatchlistItem" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "platform" "AuctionPlatform" NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "year" INTEGER,
    "make" TEXT,
    "model" TEXT,
    "vin" TEXT,
    "location" TEXT,
    "titleCode" TEXT,
    "damage" TEXT,
    "odometer" TEXT,
    "estimatedValue" DOUBLE PRECISION,
    "auctionDate" TIMESTAMP(3),
    "description" TEXT,
    "imageUrl" TEXT,
    "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sellerName" TEXT,
    "saleTitle" TEXT,
    "sellerHighlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LotWatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LotWatchlistItem_userId_idx" ON "LotWatchlistItem"("userId");

-- CreateIndex
CREATE INDEX "LotWatchlistItem_platform_lotNumber_idx" ON "LotWatchlistItem"("platform", "lotNumber");

-- CreateIndex
CREATE INDEX "LotWatchlistItem_createdAt_idx" ON "LotWatchlistItem"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LotWatchlistItem_userId_platform_lotNumber_key" ON "LotWatchlistItem"("userId", "platform", "lotNumber");

-- AddForeignKey
ALTER TABLE "LotWatchlistItem" ADD CONSTRAINT "LotWatchlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
