-- CreateTable
CREATE TABLE "DashboardStageLink" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "stageNo" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardStageLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DashboardStageLink_siteId_stageNo_idx" ON "DashboardStageLink"("siteId", "stageNo");

-- AddForeignKey
ALTER TABLE "DashboardStageLink" ADD CONSTRAINT "DashboardStageLink_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "DashboardSite"("id") ON DELETE CASCADE ON UPDATE CASCADE;
