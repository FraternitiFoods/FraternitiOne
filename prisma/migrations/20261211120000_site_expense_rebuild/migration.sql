-- CreateEnum
CREATE TYPE "SiteExpSource" AS ENUM ('SITE_FORM', 'VENDOR_FORM', 'OFFICE_FORM', 'PETTY_FORM', 'MANUAL', 'GODOWN', 'PURCHASE', 'ADVANCE_ADJUST');

-- CreateEnum
CREATE TYPE "SiteExpFormKind" AS ENUM ('MISTRI', 'MATERIAL', 'NONE');

-- CreateEnum
CREATE TYPE "SiteExpTokenSection" AS ENUM ('SITE', 'VENDOR_CONTRACTOR', 'OTHER_MISC');

-- CreateEnum
CREATE TYPE "SiteExpPayType" AS ENUM ('A', 'B', 'P');

-- CreateEnum
CREATE TYPE "SiteExpApproverSlot" AS ENUM ('YASH', 'KARAN', 'ROHIT');

-- CreateEnum
CREATE TYPE "SiteExpFormName" AS ENUM ('SITE', 'VENDOR', 'OFFICE', 'PETTY');

-- CreateEnum
CREATE TYPE "SiteExpSubmissionStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'ERROR');

-- CreateEnum
CREATE TYPE "SiteExpPaidBy" AS ENUM ('OFFICE', 'CONTRACTOR', 'OTHER');

-- CreateTable
CREATE TABLE "SiteExpSite" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteExpSite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpCategory" (
    "id" TEXT NOT NULL,
    "groupName" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "inSiteForm" BOOLEAN NOT NULL DEFAULT false,
    "formKind" "SiteExpFormKind" NOT NULL DEFAULT 'NONE',
    "isFallback" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpEntry" (
    "id" TEXT NOT NULL,
    "siteId" TEXT,
    "isAdvance" BOOLEAN NOT NULL DEFAULT false,
    "date" DATE NOT NULL,
    "particulars" TEXT NOT NULL,
    "amountPaid" DECIMAL(14,2) NOT NULL,
    "amountReceived" DECIMAL(14,2),
    "categoryId" TEXT,
    "categoryText" TEXT NOT NULL,
    "originalCategory" TEXT NOT NULL,
    "source" "SiteExpSource" NOT NULL,
    "payer" TEXT,
    "mode" TEXT,
    "filledBy" TEXT,
    "details" TEXT,
    "vendorText" TEXT,
    "taxInvoice" BOOLEAN,
    "photoLinks" TEXT[],
    "trackingId" TEXT,
    "billReceived" BOOLEAN NOT NULL DEFAULT false,
    "filedPrinted" BOOLEAN NOT NULL DEFAULT false,
    "payType" "SiteExpPayType",
    "tokenDate" DATE,
    "tokenSection" "SiteExpTokenSection",
    "tokenPaid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "contractId" TEXT,
    "purchaseRef" TEXT,
    "submissionId" TEXT,
    "splitIndex" INTEGER NOT NULL DEFAULT 0,
    "createdByName" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedByName" TEXT,

    CONSTRAINT "SiteExpEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpApproval" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "slot" "SiteExpApproverSlot" NOT NULL,
    "byUserId" TEXT,
    "byName" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpProof" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedByName" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedByName" TEXT,

    CONSTRAINT "SiteExpProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpAuditLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entryId" TEXT,
    "action" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorUserId" TEXT,
    "oldValue" JSONB,
    "newValue" JSONB,

    CONSTRAINT "SiteExpAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpTokenProof" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "rowKey" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedByName" TEXT NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedByName" TEXT,

    CONSTRAINT "SiteExpTokenProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpTokenDay" (
    "day" DATE NOT NULL,
    "pcChecked" BOOLEAN NOT NULL DEFAULT false,
    "pcCheckedBy" TEXT,
    "pcCheckedAt" TIMESTAMP(3),

    CONSTRAINT "SiteExpTokenDay_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "SiteExpContract" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "siteId" TEXT,
    "contractor" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "scope" TEXT,
    "price" DECIMAL(14,2) NOT NULL,
    "letterKey" TEXT,
    "letterName" TEXT,
    "letterLink" TEXT,
    "enteredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SiteExpContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpAdvanceMove" (
    "id" TEXT NOT NULL,
    "masterContractId" TEXT NOT NULL,
    "shareContractId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "note" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpAdvanceMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpPurchase" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "item" TEXT NOT NULL,
    "categoryText" TEXT NOT NULL,
    "categoryId" TEXT,
    "total" DECIMAL(14,2) NOT NULL,
    "paidBy" "SiteExpPaidBy" NOT NULL,
    "contractId" TEXT,
    "covered" BOOLEAN NOT NULL DEFAULT false,
    "settled" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tokenType" "SiteExpPayType",
    "proofLink" TEXT,
    "note" TEXT,
    "entryId" TEXT,
    "enteredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpStockItem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "minStock" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpStockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpStockIn" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "vendor" TEXT,
    "note" TEXT,
    "enteredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpStockIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpStockOut" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "siteId" TEXT NOT NULL,
    "takenBy" TEXT NOT NULL,
    "remark" TEXT,
    "entryId" TEXT,
    "enteredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpStockOut_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpPettyOffice" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "head" TEXT NOT NULL,
    "purpose" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "mode" TEXT,
    "billNo" TEXT,
    "proofLink" TEXT,
    "submissionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteExpPettyOffice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpBudgetInfo" (
    "siteId" TEXT NOT NULL,
    "projectName" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "location" TEXT,
    "manager" TEXT,
    "areaSqft" DECIMAL(12,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteExpBudgetInfo_pkey" PRIMARY KEY ("siteId")
);

-- CreateTable
CREATE TABLE "SiteExpExpectedBudget" (
    "siteId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteExpExpectedBudget_pkey" PRIMARY KEY ("siteId","categoryId")
);

-- CreateTable
CREATE TABLE "SiteExpFormSubmission" (
    "id" TEXT NOT NULL,
    "form" "SiteExpFormName" NOT NULL,
    "responseId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "SiteExpSubmissionStatus" NOT NULL DEFAULT 'RECEIVED',
    "error" TEXT,
    "warning" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SiteExpFormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteExpCounter" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SiteExpCounter_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpSite_nameKey_key" ON "SiteExpSite"("nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpCategory_name_key" ON "SiteExpCategory"("name");

-- CreateIndex
CREATE INDEX "SiteExpEntry_siteId_date_idx" ON "SiteExpEntry"("siteId", "date");

-- CreateIndex
CREATE INDEX "SiteExpEntry_deletedAt_date_idx" ON "SiteExpEntry"("deletedAt", "date");

-- CreateIndex
CREATE INDEX "SiteExpEntry_tokenDate_payType_idx" ON "SiteExpEntry"("tokenDate", "payType");

-- CreateIndex
CREATE INDEX "SiteExpEntry_contractId_idx" ON "SiteExpEntry"("contractId");

-- CreateIndex
CREATE INDEX "SiteExpEntry_createdAt_idx" ON "SiteExpEntry"("createdAt");

-- CreateIndex
CREATE INDEX "SiteExpEntry_categoryId_idx" ON "SiteExpEntry"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpEntry_submissionId_splitIndex_key" ON "SiteExpEntry"("submissionId", "splitIndex");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpApproval_entryId_slot_key" ON "SiteExpApproval"("entryId", "slot");

-- CreateIndex
CREATE INDEX "SiteExpProof_entryId_idx" ON "SiteExpProof"("entryId");

-- CreateIndex
CREATE INDEX "SiteExpAuditLog_entityType_entityId_idx" ON "SiteExpAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "SiteExpAuditLog_entryId_idx" ON "SiteExpAuditLog"("entryId");

-- CreateIndex
CREATE INDEX "SiteExpAuditLog_at_idx" ON "SiteExpAuditLog"("at");

-- CreateIndex
CREATE INDEX "SiteExpTokenProof_day_rowKey_idx" ON "SiteExpTokenProof"("day", "rowKey");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpContract_code_key" ON "SiteExpContract"("code");

-- CreateIndex
CREATE INDEX "SiteExpContract_siteId_idx" ON "SiteExpContract"("siteId");

-- CreateIndex
CREATE INDEX "SiteExpContract_contractor_idx" ON "SiteExpContract"("contractor");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpAdvanceMove_entryId_key" ON "SiteExpAdvanceMove"("entryId");

-- CreateIndex
CREATE INDEX "SiteExpAdvanceMove_masterContractId_idx" ON "SiteExpAdvanceMove"("masterContractId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpPurchase_ref_key" ON "SiteExpPurchase"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpPurchase_entryId_key" ON "SiteExpPurchase"("entryId");

-- CreateIndex
CREATE INDEX "SiteExpPurchase_siteId_idx" ON "SiteExpPurchase"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpStockItem_name_key" ON "SiteExpStockItem"("name");

-- CreateIndex
CREATE INDEX "SiteExpStockIn_itemId_idx" ON "SiteExpStockIn"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpStockOut_entryId_key" ON "SiteExpStockOut"("entryId");

-- CreateIndex
CREATE INDEX "SiteExpStockOut_itemId_idx" ON "SiteExpStockOut"("itemId");

-- CreateIndex
CREATE INDEX "SiteExpStockOut_siteId_idx" ON "SiteExpStockOut"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpPettyOffice_submissionId_key" ON "SiteExpPettyOffice"("submissionId");

-- CreateIndex
CREATE INDEX "SiteExpFormSubmission_status_idx" ON "SiteExpFormSubmission"("status");

-- CreateIndex
CREATE INDEX "SiteExpFormSubmission_receivedAt_idx" ON "SiteExpFormSubmission"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SiteExpFormSubmission_form_responseId_key" ON "SiteExpFormSubmission"("form", "responseId");

-- AddForeignKey
ALTER TABLE "SiteExpEntry" ADD CONSTRAINT "SiteExpEntry_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpEntry" ADD CONSTRAINT "SiteExpEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "SiteExpCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpEntry" ADD CONSTRAINT "SiteExpEntry_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SiteExpContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpEntry" ADD CONSTRAINT "SiteExpEntry_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "SiteExpFormSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpApproval" ADD CONSTRAINT "SiteExpApproval_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "SiteExpEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpProof" ADD CONSTRAINT "SiteExpProof_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "SiteExpEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpContract" ADD CONSTRAINT "SiteExpContract_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpAdvanceMove" ADD CONSTRAINT "SiteExpAdvanceMove_masterContractId_fkey" FOREIGN KEY ("masterContractId") REFERENCES "SiteExpContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpAdvanceMove" ADD CONSTRAINT "SiteExpAdvanceMove_shareContractId_fkey" FOREIGN KEY ("shareContractId") REFERENCES "SiteExpContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpAdvanceMove" ADD CONSTRAINT "SiteExpAdvanceMove_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "SiteExpEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpPurchase" ADD CONSTRAINT "SiteExpPurchase_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpPurchase" ADD CONSTRAINT "SiteExpPurchase_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SiteExpContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpPurchase" ADD CONSTRAINT "SiteExpPurchase_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "SiteExpEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpStockIn" ADD CONSTRAINT "SiteExpStockIn_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "SiteExpStockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpStockOut" ADD CONSTRAINT "SiteExpStockOut_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "SiteExpStockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpStockOut" ADD CONSTRAINT "SiteExpStockOut_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpStockOut" ADD CONSTRAINT "SiteExpStockOut_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "SiteExpEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpPettyOffice" ADD CONSTRAINT "SiteExpPettyOffice_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "SiteExpFormSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpBudgetInfo" ADD CONSTRAINT "SiteExpBudgetInfo_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpExpectedBudget" ADD CONSTRAINT "SiteExpExpectedBudget_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "SiteExpSite"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteExpExpectedBudget" ADD CONSTRAINT "SiteExpExpectedBudget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "SiteExpCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

