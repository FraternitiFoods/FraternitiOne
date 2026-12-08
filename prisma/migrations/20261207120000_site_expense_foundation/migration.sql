-- CreateEnum
CREATE TYPE "ExpenseFormGroup" AS ENUM ('MISTRI', 'MATERIAL', 'TRAVEL', 'OTHERS', 'NONE');

-- CreateEnum
CREATE TYPE "ExpenseSource" AS ENUM ('FORM', 'MANUAL', 'STOCK_OUT');

-- CreateEnum
CREATE TYPE "ExpenseFileKind" AS ENUM ('BILL', 'PROOF');

-- CreateEnum
CREATE TYPE "ExpenseOptionKind" AS ENUM ('PAYER', 'MODE', 'PAY_TYPE', 'TOKEN_SECTION');

-- CreateTable
CREATE TABLE "ExpenseCategory" (
    "id" TEXT NOT NULL,
    "mainGroup" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "formGroup" "ExpenseFormGroup" NOT NULL DEFAULT 'NONE',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApproverSlot" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "userId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApproverSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseOption" (
    "id" TEXT NOT NULL,
    "kind" "ExpenseOptionKind" NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpenseSiteAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpenseSiteAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "expenseDate" DATE NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "filledBy" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "formGroup" "ExpenseFormGroup" NOT NULL,
    "categoryId" TEXT,
    "budgetCategoryId" TEXT,
    "customCategoryName" TEXT,
    "particulars" TEXT NOT NULL,
    "details" TEXT,
    "vendorBillDetails" TEXT,
    "payer" TEXT NOT NULL,
    "modeOfPayment" TEXT NOT NULL,
    "amountPaid" DECIMAL(14,2) NOT NULL,
    "amountReceived" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxInvoice" BOOLEAN NOT NULL DEFAULT false,
    "contractId" TEXT,
    "payType" TEXT,
    "tokenDate" DATE,
    "tokenSection" TEXT,
    "tokenPaid" BOOLEAN NOT NULL DEFAULT false,
    "source" "ExpenseSource" NOT NULL DEFAULT 'FORM',
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseFile" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "kind" "ExpenseFileKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseApproval" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "byId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteBudgetInfo" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "projectName" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "location" TEXT,
    "managerName" TEXT,
    "areaSqft" DECIMAL(12,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteBudgetInfo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteBudgetLine" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "expectedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteBudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "siteId" TEXT NOT NULL,
    "contractorName" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "agreedPrice" DECIMAL(14,2) NOT NULL,
    "signedLetterKey" TEXT,
    "signedLetterName" TEXT,
    "enteredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "minStock" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockIn" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "itemId" TEXT NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "rate" DECIMAL(14,2) NOT NULL,
    "vendor" TEXT,
    "billNo" TEXT,
    "enteredById" TEXT,
    "remark" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockOut" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "itemId" TEXT NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "siteId" TEXT NOT NULL,
    "rate" DECIMAL(14,2) NOT NULL,
    "sentById" TEXT,
    "challanOrReceiver" TEXT,
    "remark" TEXT,
    "expenseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockOut_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseToken" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExpenseTokenLine" (
    "id" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "lineDate" DATE,
    "location" TEXT,
    "particulars" TEXT NOT NULL,
    "requestedA" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "requestedB" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "requestedP" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "givenA" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "givenB" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "givenP" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExpenseTokenLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseCategory_mainGroup_name_key" ON "ExpenseCategory"("mainGroup", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ApproverSlot_key_key" ON "ApproverSlot"("key");

-- CreateIndex
CREATE INDEX "ApproverSlot_userId_idx" ON "ApproverSlot"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseOption_kind_value_key" ON "ExpenseOption"("kind", "value");

-- CreateIndex
CREATE INDEX "SiteExpenseSiteAccess_siteId_idx" ON "SiteExpenseSiteAccess"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpenseSiteAccess_userId_siteId_key" ON "SiteExpenseSiteAccess"("userId", "siteId");

-- CreateIndex
CREATE INDEX "Expense_siteId_expenseDate_idx" ON "Expense"("siteId", "expenseDate");

-- CreateIndex
CREATE INDEX "Expense_enteredAt_idx" ON "Expense"("enteredAt");

-- CreateIndex
CREATE INDEX "Expense_deletedAt_idx" ON "Expense"("deletedAt");

-- CreateIndex
CREATE INDEX "Expense_contractId_idx" ON "Expense"("contractId");

-- CreateIndex
CREATE INDEX "Expense_tokenDate_idx" ON "Expense"("tokenDate");

-- CreateIndex
CREATE INDEX "Expense_createdByUserId_idx" ON "Expense"("createdByUserId");

-- CreateIndex
CREATE INDEX "ExpenseFile_expenseId_idx" ON "ExpenseFile"("expenseId");

-- CreateIndex
CREATE INDEX "ExpenseApproval_slotId_idx" ON "ExpenseApproval"("slotId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseApproval_expenseId_slotId_key" ON "ExpenseApproval"("expenseId", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteBudgetInfo_siteId_key" ON "SiteBudgetInfo"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteBudgetLine_siteId_categoryId_key" ON "SiteBudgetLine"("siteId", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_code_key" ON "Contract"("code");

-- CreateIndex
CREATE INDEX "Contract_siteId_idx" ON "Contract"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "StockItem_name_key" ON "StockItem"("name");

-- CreateIndex
CREATE INDEX "StockIn_itemId_idx" ON "StockIn"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "StockOut_expenseId_key" ON "StockOut"("expenseId");

-- CreateIndex
CREATE INDEX "StockOut_itemId_idx" ON "StockOut"("itemId");

-- CreateIndex
CREATE INDEX "StockOut_siteId_idx" ON "StockOut"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseToken_date_key" ON "ExpenseToken"("date");

-- CreateIndex
CREATE INDEX "ExpenseTokenLine_tokenId_idx" ON "ExpenseTokenLine"("tokenId");

-- AddForeignKey
ALTER TABLE "ApproverSlot" ADD CONSTRAINT "ApproverSlot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpenseSiteAccess" ADD CONSTRAINT "SiteExpenseSiteAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpenseSiteAccess" ADD CONSTRAINT "SiteExpenseSiteAccess_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_budgetCategoryId_fkey" FOREIGN KEY ("budgetCategoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseFile" ADD CONSTRAINT "ExpenseFile_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseFile" ADD CONSTRAINT "ExpenseFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseApproval" ADD CONSTRAINT "ExpenseApproval_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseApproval" ADD CONSTRAINT "ExpenseApproval_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ApproverSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseApproval" ADD CONSTRAINT "ExpenseApproval_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteBudgetInfo" ADD CONSTRAINT "SiteBudgetInfo_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteBudgetLine" ADD CONSTRAINT "SiteBudgetLine_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteBudgetLine" ADD CONSTRAINT "SiteBudgetLine_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockIn" ADD CONSTRAINT "StockIn_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockIn" ADD CONSTRAINT "StockIn_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOut" ADD CONSTRAINT "StockOut_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOut" ADD CONSTRAINT "StockOut_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOut" ADD CONSTRAINT "StockOut_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockOut" ADD CONSTRAINT "StockOut_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExpenseTokenLine" ADD CONSTRAINT "ExpenseTokenLine_tokenId_fkey" FOREIGN KEY ("tokenId") REFERENCES "ExpenseToken"("id") ON DELETE CASCADE ON UPDATE CASCADE;

