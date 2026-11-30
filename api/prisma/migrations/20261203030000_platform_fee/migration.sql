CREATE TABLE "PlatformConfig" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("key")
);

CREATE TABLE "PlatformFee" (
    "id" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "feePercent" DECIMAL(5,4) NOT NULL,
    "feeAmount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "invoicedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "waivedAt" TIMESTAMP(3),
    "waivedBy" TEXT,
    "waivedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformFee_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformFee_purchaseOrderId_key" ON "PlatformFee"("purchaseOrderId");
CREATE INDEX "PlatformFee_organisationId_status_idx" ON "PlatformFee"("organisationId", "status");
CREATE INDEX "PlatformFee_status_createdAt_idx" ON "PlatformFee"("status", "createdAt");
ALTER TABLE "PlatformFee" ADD CONSTRAINT "PlatformFee_purchaseOrderId_fkey"
FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformFee" ADD CONSTRAINT "PlatformFee_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PlatformConfig" ("key", "value", "updatedAt") VALUES ('transaction_fee_percent', '0.0000', CURRENT_TIMESTAMP);
