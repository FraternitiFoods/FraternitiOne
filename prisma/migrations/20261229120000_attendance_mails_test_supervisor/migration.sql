-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isTestSupervisor" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AttSetting" ADD COLUMN     "accountsEmails" TEXT[] DEFAULT ARRAY['accounts@fraterniti.co.in']::TEXT[],
ADD COLUMN     "accountsReportEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "checkInReminderHour" INTEGER NOT NULL DEFAULT 8,
ADD COLUMN     "checkOutReminderHour" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "lastAccountsReportFor" DATE,
ADD COLUMN     "lastCheckInReminderFor" DATE,
ADD COLUMN     "lastCheckOutReminderFor" DATE,
ADD COLUMN     "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "summaryEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "summaryHour" INTEGER NOT NULL DEFAULT 22;
