CREATE TABLE "SupplierSubscription" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'FREE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "billingInterval" TEXT NOT NULL DEFAULT 'MONTHLY',
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3),
    "invitationsUsedThisMonth" INTEGER NOT NULL DEFAULT 0,
    "invitationsMonthStart" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupplierSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupplierBillingPayment" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "supplierSubscriptionId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "leadCreditPackId" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "phone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "transactionId" TEXT,
    "providerReference" TEXT,
    "statusDescription" TEXT,
    "paidAt" TIMESTAMP(3),
    "periodEndsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupplierBillingPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SupplierSubscription_organisationId_key" ON "SupplierSubscription"("organisationId");
CREATE INDEX "SupplierSubscription_plan_status_idx" ON "SupplierSubscription"("plan", "status");
CREATE INDEX "SupplierSubscription_organisationId_status_idx" ON "SupplierSubscription"("organisationId", "status");
CREATE UNIQUE INDEX "SupplierBillingPayment_idempotencyKey_key" ON "SupplierBillingPayment"("idempotencyKey");
CREATE UNIQUE INDEX "SupplierBillingPayment_transactionId_key" ON "SupplierBillingPayment"("transactionId");
CREATE INDEX "SupplierBillingPayment_organisationId_createdAt_idx" ON "SupplierBillingPayment"("organisationId", "createdAt");
CREATE INDEX "SupplierBillingPayment_status_createdAt_idx" ON "SupplierBillingPayment"("status", "createdAt");

ALTER TABLE "SupplierSubscription" ADD CONSTRAINT "SupplierSubscription_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierBillingPayment" ADD CONSTRAINT "SupplierBillingPayment_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupplierBillingPayment" ADD CONSTRAINT "SupplierBillingPayment_supplierSubscriptionId_fkey"
FOREIGN KEY ("supplierSubscriptionId") REFERENCES "SupplierSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
