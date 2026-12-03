CREATE TABLE "ProcurementBudgetTransaction" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "requisitionId" TEXT,
    "rfqId" TEXT,
    "type" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProcurementBudgetTransaction_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProcurementBudgetTransaction_budgetId_createdAt_idx" ON "ProcurementBudgetTransaction"("budgetId", "createdAt");
CREATE INDEX "ProcurementBudgetTransaction_rfqId_type_idx" ON "ProcurementBudgetTransaction"("rfqId", "type");
CREATE INDEX "ProcurementBudgetTransaction_requisitionId_type_idx" ON "ProcurementBudgetTransaction"("requisitionId", "type");
ALTER TABLE "ProcurementBudgetTransaction" ADD CONSTRAINT "ProcurementBudgetTransaction_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "ProcurementBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;
