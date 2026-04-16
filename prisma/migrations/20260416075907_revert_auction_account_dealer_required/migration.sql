/*
  Warnings:

  - Made the column `dealerId` on table `AuctionAccount` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "AuctionAccount" ALTER COLUMN "dealerId" SET NOT NULL;
