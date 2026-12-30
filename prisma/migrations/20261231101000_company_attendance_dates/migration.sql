-- When Company Attendance was switched ON / OFF for a person (days outside are never "Absent").
ALTER TABLE "User" ADD COLUMN "companyAttendanceSince" TIMESTAMP(3),
ADD COLUMN "companyAttendanceEnded" TIMESTAMP(3);
