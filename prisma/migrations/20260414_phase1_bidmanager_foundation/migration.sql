-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'dealer', 'broker', 'customer');

-- CreateEnum
CREATE TYPE "AuctionPlatform" AS ENUM ('copart', 'iaai');

-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('watching', 'bidding', 'won', 'lost');

-- CreateEnum
CREATE TYPE "BidStatus" AS ENUM ('pending', 'submitted', 'outbid', 'won', 'lost', 'cancelled');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('bid_submitted', 'bid_outbid', 'bid_won', 'bid_lost', 'watchlist_update');

-- CreateEnum
CREATE TYPE "AccessGrantStatus" AS ENUM ('active', 'suspended', 'revoked', 'expired');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'posted', 'failed', 'reversed');

-- CreateEnum
CREATE TYPE "BidSource" AS ENUM ('desk', 'mobile', 'web', 'automation', 'sync', 'live_lane');

-- CreateEnum
CREATE TYPE "ActivityEventType" AS ENUM ('watchlist_added', 'watchlist_removed', 'bid_requested', 'bid_submitted', 'bid_status_changed', 'purchase_recorded', 'invoice_created', 'payment_recorded', 'access_grant_created', 'access_grant_updated', 'policy_updated');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dealer" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Dealer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Broker" (
    "id" UUID NOT NULL,
    "brokerCode" CHAR(8) NOT NULL,
    "userId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Broker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" UUID NOT NULL,
    "customerCode" CHAR(8),
    "userId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" UUID NOT NULL,
    "lotNumber" TEXT NOT NULL,
    "platform" "AuctionPlatform" NOT NULL,
    "status" "VehicleStatus" NOT NULL,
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
    "sourceUrl" TEXT,
    "imageUrl" TEXT,
    "imageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sellerName" TEXT,
    "saleTitle" TEXT,
    "sellerHighlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dealerId" UUID NOT NULL,
    "auctionAccountId" UUID,
    "brokerId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bid" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "brokerId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" "BidStatus" NOT NULL,
    "source" "BidSource" NOT NULL DEFAULT 'desk',
    "auctionAccountId" UUID,
    "accessGrantId" UUID,
    "enteredByUserId" UUID,
    "requestedAmount" DECIMAL(12,2),
    "approvedAmount" DECIMAL(12,2),
    "maxAllowedAmount" DECIMAL(12,2),
    "rejectedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Bid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Purchase" (
    "id" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "finalPrice" DECIMAL(12,2) NOT NULL,
    "fees" DECIMAL(12,2) NOT NULL,
    "totalCost" DECIMAL(12,2) NOT NULL,
    "customerId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuctionAccount" (
    "id" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "platform" "AuctionPlatform" NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "lastRunStatus" TEXT,
    "lastExtractedValue" TEXT,
    "lastRunDetails" JSONB,
    "lastSessionExpiresAt" TIMESTAMP(3),
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AuctionAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorUserId" UUID,
    "actorRole" "Role",
    "brokerCode" CHAR(8),
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "resource" TEXT,
    "action" TEXT,
    "dealerId" UUID,
    "entityId" UUID,
    "success" BOOLEAN NOT NULL,
    "statusCode" INTEGER,
    "errorMessage" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "requestData" JSONB,
    "responseData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuctionAccountAccessGrant" (
    "id" UUID NOT NULL,
    "auctionAccountId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "brokerId" UUID,
    "customerId" UUID,
    "grantedByUserId" UUID,
    "status" "AccessGrantStatus" NOT NULL DEFAULT 'active',
    "canViewLiveBids" BOOLEAN NOT NULL DEFAULT true,
    "canPlacePreBids" BOOLEAN NOT NULL DEFAULT true,
    "canPlaceLiveBids" BOOLEAN NOT NULL DEFAULT true,
    "canViewInvoices" BOOLEAN NOT NULL DEFAULT true,
    "canViewPayments" BOOLEAN NOT NULL DEFAULT true,
    "hideAuctionCredentials" BOOLEAN NOT NULL DEFAULT true,
    "hideMaxBidFromCustomer" BOOLEAN NOT NULL DEFAULT true,
    "requireLogoutCode" BOOLEAN NOT NULL DEFAULT false,
    "logoutCodeHash" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuctionAccountAccessGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerAccountPolicy" (
    "id" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "maxBidAmount" DECIMAL(12,2),
    "maxActiveVehicles" INTEGER,
    "maxDailyBids" INTEGER,
    "allowLiveBidding" BOOLEAN NOT NULL DEFAULT true,
    "allowPreBidding" BOOLEAN NOT NULL DEFAULT true,
    "canSeeAuctionName" BOOLEAN NOT NULL DEFAULT true,
    "canSeeSellerName" BOOLEAN NOT NULL DEFAULT true,
    "canSeeExactFees" BOOLEAN NOT NULL DEFAULT false,
    "canSeeMaxBid" BOOLEAN NOT NULL DEFAULT false,
    "canSeeUnscheduledVehicles" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerAccountPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "auctionAccountId" UUID,
    "vehicleId" UUID,
    "purchaseId" UUID,
    "brokerId" UUID,
    "customerId" UUID,
    "externalInvoiceNo" TEXT,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'draft',
    "subtotal" DECIMAL(12,2),
    "fees" DECIMAL(12,2),
    "total" DECIMAL(12,2) NOT NULL,
    "dueAt" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "customerId" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT,
    "reference" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'pending',
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" UUID NOT NULL,
    "dealerId" UUID NOT NULL,
    "actorUserId" UUID,
    "brokerId" UUID,
    "customerId" UUID,
    "auctionAccountId" UUID,
    "vehicleId" UUID,
    "bidId" UUID,
    "invoiceId" UUID,
    "type" "ActivityEventType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchlistItem" (
    "id" UUID NOT NULL,
    "brokerId" UUID,
    "customerId" UUID,
    "vehicleId" UUID NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" UUID NOT NULL,
    "brokerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPushToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPushToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationEvent" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginRateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoginRateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE INDEX "Dealer_ownerId_idx" ON "Dealer"("ownerId");

-- CreateIndex
CREATE INDEX "Dealer_createdAt_idx" ON "Dealer"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Broker_brokerCode_key" ON "Broker"("brokerCode");

-- CreateIndex
CREATE UNIQUE INDEX "Broker_userId_key" ON "Broker"("userId");

-- CreateIndex
CREATE INDEX "Broker_dealerId_idx" ON "Broker"("dealerId");

-- CreateIndex
CREATE INDEX "Broker_brokerCode_idx" ON "Broker"("brokerCode");

-- CreateIndex
CREATE INDEX "Broker_createdAt_idx" ON "Broker"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Broker_dealerId_userId_key" ON "Broker"("dealerId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_customerCode_key" ON "Customer"("customerCode");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_userId_key" ON "Customer"("userId");

-- CreateIndex
CREATE INDEX "Customer_dealerId_idx" ON "Customer"("dealerId");

-- CreateIndex
CREATE INDEX "Customer_customerCode_idx" ON "Customer"("customerCode");

-- CreateIndex
CREATE INDEX "Customer_createdAt_idx" ON "Customer"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_dealerId_userId_key" ON "Customer"("dealerId", "userId");

-- CreateIndex
CREATE INDEX "Vehicle_dealerId_idx" ON "Vehicle"("dealerId");

-- CreateIndex
CREATE INDEX "Vehicle_auctionAccountId_idx" ON "Vehicle"("auctionAccountId");

-- CreateIndex
CREATE INDEX "Vehicle_brokerId_idx" ON "Vehicle"("brokerId");

-- CreateIndex
CREATE INDEX "Vehicle_customerId_idx" ON "Vehicle"("customerId");

-- CreateIndex
CREATE INDEX "Vehicle_status_idx" ON "Vehicle"("status");

-- CreateIndex
CREATE INDEX "Vehicle_platform_idx" ON "Vehicle"("platform");

-- CreateIndex
CREATE INDEX "Vehicle_createdAt_idx" ON "Vehicle"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_dealerId_lotNumber_key" ON "Vehicle"("dealerId", "lotNumber");

-- CreateIndex
CREATE INDEX "Bid_vehicleId_idx" ON "Bid"("vehicleId");

-- CreateIndex
CREATE INDEX "Bid_brokerId_idx" ON "Bid"("brokerId");

-- CreateIndex
CREATE INDEX "Bid_customerId_idx" ON "Bid"("customerId");

-- CreateIndex
CREATE INDEX "Bid_status_idx" ON "Bid"("status");

-- CreateIndex
CREATE INDEX "Bid_source_idx" ON "Bid"("source");

-- CreateIndex
CREATE INDEX "Bid_auctionAccountId_idx" ON "Bid"("auctionAccountId");

-- CreateIndex
CREATE INDEX "Bid_accessGrantId_idx" ON "Bid"("accessGrantId");

-- CreateIndex
CREATE INDEX "Bid_enteredByUserId_idx" ON "Bid"("enteredByUserId");

-- CreateIndex
CREATE INDEX "Bid_createdAt_idx" ON "Bid"("createdAt");

-- CreateIndex
CREATE INDEX "Bid_vehicleId_createdAt_idx" ON "Bid"("vehicleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_vehicleId_key" ON "Purchase"("vehicleId");

-- CreateIndex
CREATE INDEX "Purchase_customerId_idx" ON "Purchase"("customerId");

-- CreateIndex
CREATE INDEX "Purchase_dealerId_idx" ON "Purchase"("dealerId");

-- CreateIndex
CREATE INDEX "Purchase_createdAt_idx" ON "Purchase"("createdAt");

-- CreateIndex
CREATE INDEX "AuctionAccount_dealerId_idx" ON "AuctionAccount"("dealerId");

-- CreateIndex
CREATE INDEX "AuctionAccount_platform_idx" ON "AuctionAccount"("platform");

-- CreateIndex
CREATE INDEX "AuctionAccount_createdAt_idx" ON "AuctionAccount"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX "AuditLog_actorRole_idx" ON "AuditLog"("actorRole");

-- CreateIndex
CREATE INDEX "AuditLog_brokerCode_idx" ON "AuditLog"("brokerCode");

-- CreateIndex
CREATE INDEX "AuditLog_dealerId_idx" ON "AuditLog"("dealerId");

-- CreateIndex
CREATE INDEX "AuditLog_resource_idx" ON "AuditLog"("resource");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_auctionAccountId_idx" ON "AuctionAccountAccessGrant"("auctionAccountId");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_dealerId_idx" ON "AuctionAccountAccessGrant"("dealerId");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_brokerId_idx" ON "AuctionAccountAccessGrant"("brokerId");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_customerId_idx" ON "AuctionAccountAccessGrant"("customerId");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_status_idx" ON "AuctionAccountAccessGrant"("status");

-- CreateIndex
CREATE INDEX "AuctionAccountAccessGrant_createdAt_idx" ON "AuctionAccountAccessGrant"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomerAccountPolicy_customerId_key" ON "CustomerAccountPolicy"("customerId");

-- CreateIndex
CREATE INDEX "CustomerAccountPolicy_dealerId_idx" ON "CustomerAccountPolicy"("dealerId");

-- CreateIndex
CREATE INDEX "CustomerAccountPolicy_createdAt_idx" ON "CustomerAccountPolicy"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_purchaseId_key" ON "Invoice"("purchaseId");

-- CreateIndex
CREATE INDEX "Invoice_dealerId_idx" ON "Invoice"("dealerId");

-- CreateIndex
CREATE INDEX "Invoice_auctionAccountId_idx" ON "Invoice"("auctionAccountId");

-- CreateIndex
CREATE INDEX "Invoice_vehicleId_idx" ON "Invoice"("vehicleId");

-- CreateIndex
CREATE INDEX "Invoice_brokerId_idx" ON "Invoice"("brokerId");

-- CreateIndex
CREATE INDEX "Invoice_customerId_idx" ON "Invoice"("customerId");

-- CreateIndex
CREATE INDEX "Invoice_status_idx" ON "Invoice"("status");

-- CreateIndex
CREATE INDEX "Invoice_createdAt_idx" ON "Invoice"("createdAt");

-- CreateIndex
CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");

-- CreateIndex
CREATE INDEX "Payment_dealerId_idx" ON "Payment"("dealerId");

-- CreateIndex
CREATE INDEX "Payment_customerId_idx" ON "Payment"("customerId");

-- CreateIndex
CREATE INDEX "Payment_status_idx" ON "Payment"("status");

-- CreateIndex
CREATE INDEX "Payment_createdAt_idx" ON "Payment"("createdAt");

-- CreateIndex
CREATE INDEX "ActivityEvent_dealerId_idx" ON "ActivityEvent"("dealerId");

-- CreateIndex
CREATE INDEX "ActivityEvent_actorUserId_idx" ON "ActivityEvent"("actorUserId");

-- CreateIndex
CREATE INDEX "ActivityEvent_brokerId_idx" ON "ActivityEvent"("brokerId");

-- CreateIndex
CREATE INDEX "ActivityEvent_customerId_idx" ON "ActivityEvent"("customerId");

-- CreateIndex
CREATE INDEX "ActivityEvent_auctionAccountId_idx" ON "ActivityEvent"("auctionAccountId");

-- CreateIndex
CREATE INDEX "ActivityEvent_vehicleId_idx" ON "ActivityEvent"("vehicleId");

-- CreateIndex
CREATE INDEX "ActivityEvent_bidId_idx" ON "ActivityEvent"("bidId");

-- CreateIndex
CREATE INDEX "ActivityEvent_invoiceId_idx" ON "ActivityEvent"("invoiceId");

-- CreateIndex
CREATE INDEX "ActivityEvent_type_idx" ON "ActivityEvent"("type");

-- CreateIndex
CREATE INDEX "ActivityEvent_createdAt_idx" ON "ActivityEvent"("createdAt");

-- CreateIndex
CREATE INDEX "WatchlistItem_brokerId_idx" ON "WatchlistItem"("brokerId");

-- CreateIndex
CREATE INDEX "WatchlistItem_customerId_idx" ON "WatchlistItem"("customerId");

-- CreateIndex
CREATE INDEX "WatchlistItem_vehicleId_idx" ON "WatchlistItem"("vehicleId");

-- CreateIndex
CREATE INDEX "WatchlistItem_createdAt_idx" ON "WatchlistItem"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistItem_brokerId_vehicleId_key" ON "WatchlistItem"("brokerId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "WatchlistItem_customerId_vehicleId_key" ON "WatchlistItem"("customerId", "vehicleId");

-- CreateIndex
CREATE INDEX "SavedSearch_brokerId_idx" ON "SavedSearch"("brokerId");

-- CreateIndex
CREATE INDEX "SavedSearch_createdAt_idx" ON "SavedSearch"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "UserPushToken_token_key" ON "UserPushToken"("token");

-- CreateIndex
CREATE INDEX "UserPushToken_userId_idx" ON "UserPushToken"("userId");

-- CreateIndex
CREATE INDEX "UserPushToken_lastSeenAt_idx" ON "UserPushToken"("lastSeenAt");

-- CreateIndex
CREATE INDEX "NotificationEvent_userId_idx" ON "NotificationEvent"("userId");

-- CreateIndex
CREATE INDEX "NotificationEvent_type_idx" ON "NotificationEvent"("type");

-- CreateIndex
CREATE INDEX "NotificationEvent_createdAt_idx" ON "NotificationEvent"("createdAt");

-- CreateIndex
CREATE INDEX "NotificationEvent_readAt_idx" ON "NotificationEvent"("readAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE INDEX "RefreshToken_revokedAt_idx" ON "RefreshToken"("revokedAt");

-- CreateIndex
CREATE INDEX "LoginRateLimit_resetAt_idx" ON "LoginRateLimit"("resetAt");

-- AddForeignKey
ALTER TABLE "Dealer" ADD CONSTRAINT "Dealer_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broker" ADD CONSTRAINT "Broker_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Broker" ADD CONSTRAINT "Broker_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_auctionAccountId_fkey" FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_auctionAccountId_fkey" FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_accessGrantId_fkey" FOREIGN KEY ("accessGrantId") REFERENCES "AuctionAccountAccessGrant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAccount" ADD CONSTRAINT "AuctionAccount_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAccountAccessGrant" ADD CONSTRAINT "AuctionAccountAccessGrant_auctionAccountId_fkey" FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAccountAccessGrant" ADD CONSTRAINT "AuctionAccountAccessGrant_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAccountAccessGrant" ADD CONSTRAINT "AuctionAccountAccessGrant_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAccountAccessGrant" ADD CONSTRAINT "AuctionAccountAccessGrant_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerAccountPolicy" ADD CONSTRAINT "CustomerAccountPolicy_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerAccountPolicy" ADD CONSTRAINT "CustomerAccountPolicy_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_auctionAccountId_fkey" FOREIGN KEY ("auctionAccountId") REFERENCES "AuctionAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_dealerId_fkey" FOREIGN KEY ("dealerId") REFERENCES "Dealer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistItem" ADD CONSTRAINT "WatchlistItem_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "Broker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPushToken" ADD CONSTRAINT "UserPushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationEvent" ADD CONSTRAINT "NotificationEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

