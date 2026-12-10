-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TulsiPayoutStatus" AS ENUM ('PAID', 'DUE');

-- CreateTable
CREATE TABLE "TulsiUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL DEFAULT '',
    "alertPayout" BOOLEAN NOT NULL DEFAULT true,
    "alertSignup" BOOLEAN NOT NULL DEFAULT true,
    "alertRenewal" BOOLEAN NOT NULL DEFAULT true,
    "alertRoyaltySummary" BOOLEAN NOT NULL DEFAULT true,
    "alertStoreClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TulsiUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TulsiSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TulsiSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TulsiLoginAttempt" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TulsiLoginAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TulsiStore" (
    "id" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "openYear" INTEGER NOT NULL,
    "held" BOOLEAN NOT NULL,
    "signupOrder" INTEGER,

    CONSTRAINT "TulsiStore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TulsiPayout" (
    "id" TEXT NOT NULL,
    "licenceYear" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "amountRupees" INTEGER NOT NULL,
    "status" "TulsiPayoutStatus" NOT NULL,

    CONSTRAINT "TulsiPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TulsiScenario" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "totalRupees" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "isStress" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TulsiScenario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TulsiUser_email_key" ON "TulsiUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "TulsiSession_tokenHash_key" ON "TulsiSession"("tokenHash");

-- CreateIndex
CREATE INDEX "TulsiSession_userId_idx" ON "TulsiSession"("userId");

-- CreateIndex
CREATE INDEX "TulsiLoginAttempt_email_createdAt_idx" ON "TulsiLoginAttempt"("email", "createdAt");

-- CreateIndex
CREATE INDEX "TulsiStore_openYear_idx" ON "TulsiStore"("openYear");

-- CreateIndex
CREATE UNIQUE INDEX "TulsiStore_city_area_key" ON "TulsiStore"("city", "area");

-- CreateIndex
CREATE UNIQUE INDEX "TulsiPayout_licenceYear_quarter_key" ON "TulsiPayout"("licenceYear", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "TulsiScenario_label_key" ON "TulsiScenario"("label");

-- AddForeignKey
ALTER TABLE "TulsiSession" ADD CONSTRAINT "TulsiSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "TulsiUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

