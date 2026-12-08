-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "travelRoute" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseFile_storageKey_key" ON "ExpenseFile"("storageKey");

