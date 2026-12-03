-- CreateEnum
CREATE TYPE "PoDispatchType" AS ENUM ('FULL', 'PARTIAL');

-- CreateEnum
CREATE TYPE "PoReceiptType" AS ENUM ('FULL', 'PARTIAL', 'WITH_DAMAGE');

-- CreateEnum
CREATE TYPE "PoTrackTokenKind" AS ENUM ('DISPATCH', 'RECEIVING');

-- AlterTable
ALTER TABLE "Site" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "outletId" TEXT;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "code" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "code" TEXT;

-- AlterTable
ALTER TABLE "CategoryVendor" ADD COLUMN     "code" TEXT;

-- AlterTable
-- "contentHash" already exists on the Neon preview DB (a preview-only migration that was never in git),
-- but not in production: IF NOT EXISTS keeps this migration valid for both.
ALTER TABLE "ItemPhoto" ADD COLUMN IF NOT EXISTS "contentHash" TEXT,
ADD COLUMN IF NOT EXISTS "url" TEXT;

-- AlterTable
ALTER TABLE "SiteItem" ADD COLUMN     "vendorId" TEXT;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "deliveryMailSentAt" TIMESTAMP(3),
ADD COLUMN     "discountAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discountPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "dispatchMailSentAt" TIMESTAMP(3),
ADD COLUMN     "expectedDeliveryOn" TIMESTAMP(3),
ADD COLUMN     "expectedDispatchOn" TIMESTAMP(3),
ADD COLUMN     "vendorMailSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PoDispatch" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "dispatchDate" TIMESTAMP(3) NOT NULL,
    "type" "PoDispatchType" NOT NULL,
    "truckNumber" TEXT,
    "truckCapacity" TEXT,
    "transportCharges" DECIMAL(14,2),
    "remarks" TEXT,
    "submittedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PoReceiving" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "receivingDate" TIMESTAMP(3) NOT NULL,
    "type" "PoReceiptType" NOT NULL,
    "supervisorName" TEXT,
    "damageDetails" TEXT,
    "remarks" TEXT,
    "submittedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoReceiving_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PoTrackToken" (
    "id" TEXT NOT NULL,
    "poId" TEXT NOT NULL,
    "kind" "PoTrackTokenKind" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoTrackToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PoDispatch_poId_idx" ON "PoDispatch"("poId");

-- CreateIndex
CREATE INDEX "PoReceiving_poId_idx" ON "PoReceiving"("poId");

-- CreateIndex
CREATE UNIQUE INDEX "PoTrackToken_tokenHash_key" ON "PoTrackToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PoTrackToken_poId_idx" ON "PoTrackToken"("poId");

-- CreateIndex
CREATE UNIQUE INDEX "Site_outletId_key" ON "Site"("outletId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_code_key" ON "Category"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Vendor_code_key" ON "Vendor"("code");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryVendor_code_key" ON "CategoryVendor"("code");

-- CreateIndex
CREATE INDEX "SiteItem_vendorId_idx" ON "SiteItem"("vendorId");

-- AddForeignKey
ALTER TABLE "SiteItem" ADD CONSTRAINT "SiteItem_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoDispatch" ADD CONSTRAINT "PoDispatch_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoReceiving" ADD CONSTRAINT "PoReceiving_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PoTrackToken" ADD CONSTRAINT "PoTrackToken_poId_fkey" FOREIGN KEY ("poId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

