-- Drops the OLD Site Expense module (15 tables, 4 enums). Removed 2026-12-11 in favour of the SiteExp* rebuild.
-- NOT in prisma/migrations on purpose: the live site still runs the old code. After the new code is live on
-- prod, move this folder to prisma/migrations/<timestamp>_drop_old_site_expense and run it on prod (owner OK).
-- Backup of the data: C:\Users\gupta\site-expense-backup-2026-12-11\ (outside git).

-- DropForeignKey
ALTER TABLE "ApproverSlot" DROP CONSTRAINT "ApproverSlot_userId_fkey";

-- DropForeignKey
ALTER TABLE "SiteExpenseSiteAccess" DROP CONSTRAINT "SiteExpenseSiteAccess_userId_fkey";

-- DropForeignKey
ALTER TABLE "SiteExpenseSiteAccess" DROP CONSTRAINT "SiteExpenseSiteAccess_siteId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_siteId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_createdByUserId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_budgetCategoryId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_contractId_fkey";

-- DropForeignKey
ALTER TABLE "Expense" DROP CONSTRAINT "Expense_deletedById_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseFile" DROP CONSTRAINT "ExpenseFile_expenseId_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseFile" DROP CONSTRAINT "ExpenseFile_uploadedById_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseApproval" DROP CONSTRAINT "ExpenseApproval_expenseId_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseApproval" DROP CONSTRAINT "ExpenseApproval_slotId_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseApproval" DROP CONSTRAINT "ExpenseApproval_byId_fkey";

-- DropForeignKey
ALTER TABLE "SiteBudgetInfo" DROP CONSTRAINT "SiteBudgetInfo_siteId_fkey";

-- DropForeignKey
ALTER TABLE "SiteBudgetLine" DROP CONSTRAINT "SiteBudgetLine_siteId_fkey";

-- DropForeignKey
ALTER TABLE "SiteBudgetLine" DROP CONSTRAINT "SiteBudgetLine_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "Contract" DROP CONSTRAINT "Contract_siteId_fkey";

-- DropForeignKey
ALTER TABLE "Contract" DROP CONSTRAINT "Contract_enteredById_fkey";

-- DropForeignKey
ALTER TABLE "StockIn" DROP CONSTRAINT "StockIn_itemId_fkey";

-- DropForeignKey
ALTER TABLE "StockIn" DROP CONSTRAINT "StockIn_enteredById_fkey";

-- DropForeignKey
ALTER TABLE "StockOut" DROP CONSTRAINT "StockOut_itemId_fkey";

-- DropForeignKey
ALTER TABLE "StockOut" DROP CONSTRAINT "StockOut_siteId_fkey";

-- DropForeignKey
ALTER TABLE "StockOut" DROP CONSTRAINT "StockOut_sentById_fkey";

-- DropForeignKey
ALTER TABLE "StockOut" DROP CONSTRAINT "StockOut_expenseId_fkey";

-- DropForeignKey
ALTER TABLE "ExpenseTokenLine" DROP CONSTRAINT "ExpenseTokenLine_tokenId_fkey";

-- DropTable
DROP TABLE "ExpenseCategory";

-- DropTable
DROP TABLE "ApproverSlot";

-- DropTable
DROP TABLE "ExpenseOption";

-- DropTable
DROP TABLE "SiteExpenseSiteAccess";

-- DropTable
DROP TABLE "Expense";

-- DropTable
DROP TABLE "ExpenseFile";

-- DropTable
DROP TABLE "ExpenseApproval";

-- DropTable
DROP TABLE "SiteBudgetInfo";

-- DropTable
DROP TABLE "SiteBudgetLine";

-- DropTable
DROP TABLE "Contract";

-- DropTable
DROP TABLE "StockItem";

-- DropTable
DROP TABLE "StockIn";

-- DropTable
DROP TABLE "StockOut";

-- DropTable
DROP TABLE "ExpenseToken";

-- DropTable
DROP TABLE "ExpenseTokenLine";

-- DropEnum
DROP TYPE "ExpenseFormGroup";

-- DropEnum
DROP TYPE "ExpenseSource";

-- DropEnum
DROP TYPE "ExpenseFileKind";

-- DropEnum
DROP TYPE "ExpenseOptionKind";

