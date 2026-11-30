/*
  Warnings:

  - Changed the type of `category` on the `BudgetLine` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.
  - Added the required column `budgetImpact` to the `ChangeOrder` table without a default value. This is not possible if the table is not empty.
  - Changed the type of `category` on the `ProjectCost` table. No cast exists, the column would be dropped and recreated, which cannot be done if there is data, since the column is required.

*/
-- AlterTable
ALTER TABLE "AutomationEvent" ADD COLUMN     "processedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "BudgetLine" DROP COLUMN "category",
ADD COLUMN     "category" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "ChangeOrder" ADD COLUMN     "budgetImpact" DECIMAL(18,2) NOT NULL;

-- AlterTable
ALTER TABLE "ProjectCost" DROP COLUMN "category",
ADD COLUMN     "category" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "AutomationEvent_processedAt_createdAt_idx" ON "AutomationEvent"("processedAt", "createdAt");
