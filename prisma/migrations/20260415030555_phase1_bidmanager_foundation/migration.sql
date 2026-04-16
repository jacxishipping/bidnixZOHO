-- CreateTable
CREATE TABLE "BrokerRelationship" (
    "id" UUID NOT NULL,
    "parentBrokerId" UUID NOT NULL,
    "childBrokerId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrokerRelationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerDeviceSession" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "deviceId" TEXT NOT NULL,
    "platform" TEXT,
    "appVersion" TEXT,
    "logoutProtected" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "CustomerDeviceSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleAssignment" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "brokerId" UUID,
    "customerId" UUID,
    "auctionAccountId" UUID,
    "assignedByUserId" UUID,
    "status" TEXT NOT NULL DEFAULT 'active',
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "VehicleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrokerRelationship_dealerId_idx" ON "BrokerRelationship"("dealerId");

-- CreateIndex
CREATE UNIQUE INDEX "BrokerRelationship_parentBrokerId_childBrokerId_key" ON "BrokerRelationship"("parentBrokerId", "childBrokerId");

-- CreateIndex
CREATE INDEX "CustomerDeviceSession_customerId_idx" ON "CustomerDeviceSession"("customerId");

-- CreateIndex
CREATE INDEX "CustomerDeviceSession_userId_idx" ON "CustomerDeviceSession"("userId");

-- CreateIndex
CREATE INDEX "CustomerDeviceSession_lastSeenAt_idx" ON "CustomerDeviceSession"("lastSeenAt");

-- CreateIndex
CREATE INDEX "VehicleAssignment_vehicleId_idx" ON "VehicleAssignment"("vehicleId");

-- CreateIndex
CREATE INDEX "VehicleAssignment_dealerId_idx" ON "VehicleAssignment"("dealerId");

-- CreateIndex
CREATE INDEX "VehicleAssignment_brokerId_idx" ON "VehicleAssignment"("brokerId");

-- CreateIndex
CREATE INDEX "VehicleAssignment_customerId_idx" ON "VehicleAssignment"("customerId");

-- AddForeignKey
ALTER TABLE "BrokerRelationship" ADD CONSTRAINT "BrokerRelationship_parentBrokerId_fkey" FOREIGN KEY ("parentBrokerId") REFERENCES "Broker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerRelationship" ADD CONSTRAINT "BrokerRelationship_childBrokerId_fkey" FOREIGN KEY ("childBrokerId") REFERENCES "Broker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrokerRelationship" ADD CONSTRAINT "BrokerRelationship_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerDeviceSession" ADD CONSTRAINT "CustomerDeviceSession_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerDeviceSession" ADD CONSTRAINT "CustomerDeviceSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_auctionAccountId_fkey" FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
