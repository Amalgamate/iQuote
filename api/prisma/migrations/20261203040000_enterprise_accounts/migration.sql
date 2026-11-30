ALTER TABLE "RFQ" ADD COLUMN "priorityMatching" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "EnterpriseAccount" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "accountManager" TEXT NOT NULL,
    "accountManagerEmail" TEXT NOT NULL,
    "accountManagerPhone" TEXT,
    "contractStart" TIMESTAMP(3) NOT NULL,
    "contractEnd" TIMESTAMP(3) NOT NULL,
    "monthlyRFQLimit" INTEGER NOT NULL DEFAULT 0,
    "dedicatedSupplierPool" JSONB NOT NULL DEFAULT '[]',
    "priorityMatching" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "suspendedAt" TIMESTAMP(3),
    "suspendedReason" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EnterpriseAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EnterpriseAccount_organisationId_key" ON "EnterpriseAccount"("organisationId");
CREATE INDEX "EnterpriseAccount_status_contractEnd_idx" ON "EnterpriseAccount"("status", "contractEnd");
CREATE INDEX "EnterpriseAccount_organisationId_status_idx" ON "EnterpriseAccount"("organisationId", "status");
ALTER TABLE "EnterpriseAccount" ADD CONSTRAINT "EnterpriseAccount_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
