-- Company Attendance (office employees) next to the existing site supervisor attendance.
-- Additive: the code that is live before this deploy keeps working (every existing row is group SITE).

-- CreateEnum
CREATE TYPE "AttGroup" AS ENUM ('SITE', 'COMPANY');
CREATE TYPE "AttLeaveType" AS ENUM ('CASUAL', 'SICK', 'UNPAID', 'WFH');
CREATE TYPE "AttLeaveHalf" AS ENUM ('FIRST', 'SECOND');
CREATE TYPE "AttLeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "companyAttendance" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AttPlace" ADD COLUMN "isOffice" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AttDay" ADD COLUMN "group" "AttGroup" NOT NULL DEFAULT 'SITE',
ADD COLUMN "officeId" TEXT,
ALTER COLUMN "siteId" DROP NOT NULL;
ALTER TABLE "AttDay" ADD CONSTRAINT "AttDay_place_check" CHECK (
  ("group" = 'SITE' AND "siteId" IS NOT NULL AND "officeId" IS NULL) OR
  ("group" = 'COMPANY' AND "officeId" IS NOT NULL AND "siteId" IS NULL)
);

-- Holidays are kept per group
ALTER TABLE "AttHoliday" ADD COLUMN "group" "AttGroup" NOT NULL DEFAULT 'SITE';
ALTER TABLE "AttHoliday" DROP CONSTRAINT "AttHoliday_pkey",
ADD CONSTRAINT "AttHoliday_pkey" PRIMARY KEY ("group", "date");

-- CreateTable
CREATE TABLE "AttEmployeeOffice" (
    "userId" TEXT NOT NULL,
    "officeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttEmployeeOffice_pkey" PRIMARY KEY ("userId","officeId")
);

-- CreateTable
CREATE TABLE "AttLeave" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "AttLeaveType" NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "half" "AttLeaveHalf",
    "reason" TEXT NOT NULL,
    "status" "AttLeaveStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttLeave_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttEmployeeOffice_officeId_idx" ON "AttEmployeeOffice"("officeId");
CREATE INDEX "AttLeave_userId_fromDate_idx" ON "AttLeave"("userId", "fromDate");
CREATE INDEX "AttLeave_status_fromDate_idx" ON "AttLeave"("status", "fromDate");
CREATE INDEX "AttDay_officeId_date_idx" ON "AttDay"("officeId", "date");
CREATE INDEX "AttDay_group_date_idx" ON "AttDay"("group", "date");
CREATE INDEX "AttDay_group_reviewStatus_idx" ON "AttDay"("group", "reviewStatus");

-- AddForeignKey
ALTER TABLE "AttDay" ADD CONSTRAINT "AttDay_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "AttPlace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AttEmployeeOffice" ADD CONSTRAINT "AttEmployeeOffice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttEmployeeOffice" ADD CONSTRAINT "AttEmployeeOffice_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "AttPlace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttLeave" ADD CONSTRAINT "AttLeave_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The company settings row: late after 11:00, full day 8 h, every email OFF until an Admin turns it on (same values as COMPANY_DEFAULTS in settings-shape.ts)
INSERT INTO "AttSetting" ("id", "shiftStart", "lateAfterMinutes", "halfDayMinHours", "fullDayMinHours", "liveTrackingEnabled", "summaryEnabled", "remindersEnabled", "accountsReportEnabled", "checkInReminderHour", "accountsEmails", "updatedAt")
VALUES ('company', '11:00', 0, 4, 8, true, false, false, false, 10, ARRAY[]::TEXT[], CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
