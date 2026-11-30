-- Phase 3: Institutional Procurement

CREATE TABLE "InstitutionProfile" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "institutionType" TEXT NOT NULL,
    "registrationNo" TEXT,
    "department" TEXT,
    "budgetYear" INTEGER,
    "annualBudget" DECIMAL(14,2),
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "approvalLevels" INTEGER NOT NULL DEFAULT 2,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InstitutionProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InstitutionProfile_organisationId_key" ON "InstitutionProfile"("organisationId");

ALTER TABLE "InstitutionProfile" ADD CONSTRAINT "InstitutionProfile_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ProcurementBudget" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "totalAmount" DECIMAL(14,2) NOT NULL,
    "spentAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProcurementBudget_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProcurementBudget_institutionId_status_idx" ON "ProcurementBudget"("institutionId", "status");

ALTER TABLE "ProcurementBudget" ADD CONSTRAINT "ProcurementBudget_institutionId_fkey"
FOREIGN KEY ("institutionId") REFERENCES "InstitutionProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ProcurementRequisition" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "budgetId" TEXT,
    "rfqId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "requestedBy" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "department" TEXT,
    "estimatedAmount" DECIMAL(14,2),
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "requiredBy" TIMESTAMP(3),
    "lineItems" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProcurementRequisition_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProcurementRequisition_institutionId_status_idx" ON "ProcurementRequisition"("institutionId", "status");
CREATE INDEX "ProcurementRequisition_budgetId_idx" ON "ProcurementRequisition"("budgetId");

ALTER TABLE "ProcurementRequisition" ADD CONSTRAINT "ProcurementRequisition_institutionId_fkey"
FOREIGN KEY ("institutionId") REFERENCES "InstitutionProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProcurementRequisition" ADD CONSTRAINT "ProcurementRequisition_budgetId_fkey"
FOREIGN KEY ("budgetId") REFERENCES "ProcurementBudget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ProcurementRequisition" ADD CONSTRAINT "ProcurementRequisition_rfqId_fkey"
FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ProcurementApproval" (
    "id" TEXT NOT NULL,
    "requisitionId" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "approverId" TEXT NOT NULL,
    "approverName" TEXT NOT NULL,
    "approverRole" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "comments" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProcurementApproval_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProcurementApproval_requisitionId_level_idx" ON "ProcurementApproval"("requisitionId", "level");
CREATE INDEX "ProcurementApproval_approverId_status_idx" ON "ProcurementApproval"("approverId", "status");

ALTER TABLE "ProcurementApproval" ADD CONSTRAINT "ProcurementApproval_requisitionId_fkey"
FOREIGN KEY ("requisitionId") REFERENCES "ProcurementRequisition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
