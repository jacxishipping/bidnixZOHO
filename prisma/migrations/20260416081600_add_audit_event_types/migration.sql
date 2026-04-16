-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityEventType" ADD VALUE 'dealer_created';
ALTER TYPE "ActivityEventType" ADD VALUE 'dealer_updated';
ALTER TYPE "ActivityEventType" ADD VALUE 'dealer_deleted';
ALTER TYPE "ActivityEventType" ADD VALUE 'broker_created';
ALTER TYPE "ActivityEventType" ADD VALUE 'broker_updated';
ALTER TYPE "ActivityEventType" ADD VALUE 'broker_deleted';
ALTER TYPE "ActivityEventType" ADD VALUE 'customer_created';
ALTER TYPE "ActivityEventType" ADD VALUE 'customer_updated';
ALTER TYPE "ActivityEventType" ADD VALUE 'customer_deleted';
ALTER TYPE "ActivityEventType" ADD VALUE 'login_success';
ALTER TYPE "ActivityEventType" ADD VALUE 'login_failed';
