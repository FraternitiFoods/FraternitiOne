-- CreateEnum
CREATE TYPE "AttDayStatus" AS ENUM ('OPEN', 'COMPLETE', 'NO_CHECKOUT', 'MANUAL');

-- CreateEnum
CREATE TYPE "AttDayType" AS ENUM ('FULL', 'HALF', 'SHORT', 'ABSENT');

-- CreateEnum
CREATE TYPE "AttReviewStatus" AS ENUM ('PENDING', 'OK', 'REJECTED');

-- CreateEnum
CREATE TYPE "AttEventType" AS ENUM ('CHECK_IN', 'PRESENCE', 'CHECK_OUT');

-- CreateEnum
CREATE TYPE "AttMark" AS ENUM ('PRESENT', 'HALF', 'ABSENT');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'SITE_SUPERVISOR';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deviceBoundAt" TIMESTAMP(3),
ADD COLUMN     "deviceId" TEXT;

-- CreateTable
CREATE TABLE "AttSiteGeo" (
    "siteId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "radiusM" INTEGER NOT NULL DEFAULT 200,
    "accuracyM" DOUBLE PRECISION,
    "setById" TEXT,
    "setByName" TEXT NOT NULL,
    "setAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttSiteGeo_pkey" PRIMARY KEY ("siteId")
);

-- CreateTable
CREATE TABLE "AttSupervisorSite" (
    "userId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttSupervisorSite_pkey" PRIMARY KEY ("userId","siteId")
);

-- CreateTable
CREATE TABLE "AttDay" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "checkInAt" TIMESTAMP(3),
    "checkOutAt" TIMESTAMP(3),
    "status" "AttDayStatus" NOT NULL DEFAULT 'OPEN',
    "hoursWorked" DOUBLE PRECISION,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "holidayWork" BOOLEAN NOT NULL DEFAULT false,
    "dayType" "AttDayType",
    "reviewStatus" "AttReviewStatus" NOT NULL DEFAULT 'OK',
    "reviewedById" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttEvent" (
    "id" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "type" "AttEventType" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "serverTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracyM" DOUBLE PRECISION,
    "distanceFromSiteM" DOUBLE PRECISION,
    "siteId" TEXT NOT NULL,
    "photoKey" TEXT,
    "deviceId" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "flags" TEXT[],
    "windowIndex" INTEGER,

    CONSTRAINT "AttEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttWorker" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trade" TEXT NOT NULL,
    "contractor" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttWorker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttWorkerMark" (
    "workerId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "AttMark" NOT NULL,
    "markedById" TEXT,
    "markedByName" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttWorkerMark_pkey" PRIMARY KEY ("workerId","date")
);

-- CreateTable
CREATE TABLE "AttHoliday" (
    "date" DATE NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "AttHoliday_pkey" PRIMARY KEY ("date")
);

-- CreateTable
CREATE TABLE "AttSetting" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "shiftStart" TEXT NOT NULL DEFAULT '09:30',
    "lateAfterMinutes" INTEGER NOT NULL DEFAULT 0,
    "halfDayMinHours" DOUBLE PRECISION NOT NULL DEFAULT 4,
    "fullDayMinHours" DOUBLE PRECISION NOT NULL DEFAULT 7,
    "radiusDefaultM" INTEGER NOT NULL DEFAULT 200,
    "weakGpsAccuracyM" INTEGER NOT NULL DEFAULT 100,
    "selfieRequired" BOOLEAN NOT NULL DEFAULT true,
    "presenceWindows" JSONB NOT NULL DEFAULT '[{"start":"12:00","end":"13:30"},{"start":"15:30","end":"17:00"}]',
    "photoRetentionDays" INTEGER NOT NULL DEFAULT 90,
    "deviceLock" BOOLEAN NOT NULL DEFAULT true,
    "allowWithoutLocation" BOOLEAN NOT NULL DEFAULT false,
    "adminCanMark" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttSupervisorSite_siteId_idx" ON "AttSupervisorSite"("siteId");

-- CreateIndex
CREATE INDEX "AttDay_siteId_date_idx" ON "AttDay"("siteId", "date");

-- CreateIndex
CREATE INDEX "AttDay_date_idx" ON "AttDay"("date");

-- CreateIndex
CREATE INDEX "AttDay_reviewStatus_idx" ON "AttDay"("reviewStatus");

-- CreateIndex
CREATE UNIQUE INDEX "AttDay_userId_date_key" ON "AttDay"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "AttEvent_idempotencyKey_key" ON "AttEvent"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AttEvent_dayId_idx" ON "AttEvent"("dayId");

-- CreateIndex
CREATE INDEX "AttEvent_serverTime_idx" ON "AttEvent"("serverTime");

-- CreateIndex
CREATE INDEX "AttWorker_siteId_active_idx" ON "AttWorker"("siteId", "active");

-- CreateIndex
CREATE INDEX "AttWorkerMark_date_idx" ON "AttWorkerMark"("date");

-- AddForeignKey
ALTER TABLE "AttSiteGeo" ADD CONSTRAINT "AttSiteGeo_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttSupervisorSite" ADD CONSTRAINT "AttSupervisorSite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttSupervisorSite" ADD CONSTRAINT "AttSupervisorSite_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttDay" ADD CONSTRAINT "AttDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttDay" ADD CONSTRAINT "AttDay_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttEvent" ADD CONSTRAINT "AttEvent_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "AttDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttWorker" ADD CONSTRAINT "AttWorker_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttWorkerMark" ADD CONSTRAINT "AttWorkerMark_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "AttWorker"("id") ON DELETE CASCADE ON UPDATE CASCADE;

