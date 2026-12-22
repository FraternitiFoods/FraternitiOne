-- AlterTable
ALTER TABLE "AttDay" ADD COLUMN     "trackerAppVersion" TEXT,
ADD COLUMN     "trackerDiag" TEXT,
ADD COLUMN     "trackerDiagAt" TIMESTAMP(3),
ADD COLUMN     "trackerFixAt" TIMESTAMP(3);
