-- AlterTable
ALTER TABLE "AttSetting" ADD COLUMN     "lastSummaryFor" DATE,
ADD COLUMN     "summaryEmails" TEXT[] DEFAULT ARRAY[]::TEXT[];
