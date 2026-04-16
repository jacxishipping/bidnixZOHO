-- CreateIndex
CREATE INDEX "AuctionAccount_status_deletedAt_idx" ON "AuctionAccount"("status", "deletedAt");

-- CreateIndex
CREATE INDEX "AuctionAccount_dealerId_status_deletedAt_idx" ON "AuctionAccount"("dealerId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Broker_dealerId_deletedAt_idx" ON "Broker"("dealerId", "deletedAt");

-- CreateIndex
CREATE INDEX "Customer_dealerId_deletedAt_idx" ON "Customer"("dealerId", "deletedAt");

-- CreateIndex
CREATE INDEX "Vehicle_dealerId_status_deletedAt_idx" ON "Vehicle"("dealerId", "status", "deletedAt");

-- CreateIndex
CREATE INDEX "Vehicle_dealerId_deletedAt_idx" ON "Vehicle"("dealerId", "deletedAt");
