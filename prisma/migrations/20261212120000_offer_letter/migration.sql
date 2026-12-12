-- CreateEnum
CREATE TYPE "OfferPositionType" AS ENUM ('CHEF', 'OTHER');

-- CreateTable
CREATE TABLE "OfferLetter" (
    "id" TEXT NOT NULL,
    "letterDate" DATE NOT NULL,
    "fullName" TEXT NOT NULL,
    "positionType" "OfferPositionType" NOT NULL,
    "positionName" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL,
    "reportingDate" DATE NOT NULL,
    "acceptBy" DATE NOT NULL,
    "salary" INTEGER NOT NULL,
    "company" TEXT NOT NULL,
    "footerAddress" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferLetter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfferLetter_createdAt_idx" ON "OfferLetter"("createdAt");

-- CreateIndex
CREATE INDEX "OfferLetter_fullName_idx" ON "OfferLetter"("fullName");

-- CreateIndex
CREATE INDEX "OfferLetter_company_idx" ON "OfferLetter"("company");
