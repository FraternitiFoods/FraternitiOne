-- AlterTable
ALTER TABLE "AttDay" ADD COLUMN     "fakeGpsSeen" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "gapAlertedAt" TIMESTAMP(3),
ADD COLUMN     "lastAccuracyM" DOUBLE PRECISION,
ADD COLUMN     "lastDistanceM" DOUBLE PRECISION,
ADD COLUMN     "lastLat" DOUBLE PRECISION,
ADD COLUMN     "lastLng" DOUBLE PRECISION,
ADD COLUMN     "lastPingAt" TIMESTAMP(3),
ADD COLUMN     "trackingTokenHash" TEXT;

-- AlterTable
ALTER TABLE "AttSetting" ADD COLUMN     "breadcrumbRetentionDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "liveTrackingEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "signalGapFlagMinutes" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE "AttLocationPing" (
    "id" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyM" DOUBLE PRECISION,
    "distanceFromSiteM" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "kind" TEXT,

    CONSTRAINT "AttLocationPing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttLocationPing_recordedAt_idx" ON "AttLocationPing"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AttLocationPing_dayId_recordedAt_key" ON "AttLocationPing"("dayId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AttDay_trackingTokenHash_key" ON "AttDay"("trackingTokenHash");

-- AddForeignKey
ALTER TABLE "AttLocationPing" ADD CONSTRAINT "AttLocationPing_dayId_fkey" FOREIGN KEY ("dayId") REFERENCES "AttDay"("id") ON DELETE CASCADE ON UPDATE CASCADE;
