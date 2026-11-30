CREATE TABLE "RestockingSchedule" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supplierId" TEXT,
    "supplierOrgId" TEXT,
    "frequency" TEXT NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lineItems" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "deliveryAddress" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RestockingSchedule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RestockingSchedule_active_nextRunAt_idx" ON "RestockingSchedule"("active", "nextRunAt");
CREATE INDEX "RestockingSchedule_organisationId_active_idx" ON "RestockingSchedule"("organisationId", "active");

ALTER TABLE "RestockingSchedule" ADD CONSTRAINT "RestockingSchedule_organisationId_fkey"
    FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RestockingSchedule" ADD CONSTRAINT "RestockingSchedule_supplierId_fkey"
    FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RestockingSchedule" ADD CONSTRAINT "RestockingSchedule_supplierOrgId_fkey"
    FOREIGN KEY ("supplierOrgId") REFERENCES "Organisation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
