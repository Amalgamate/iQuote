CREATE TABLE "LeadCredit" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LeadCredit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LeadCreditTransaction" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "leadCreditId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "invitationId" TEXT,
    "rfqId" TEXT,
    "billingRef" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadCreditTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LeadCreditPack" (
    "id" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "priceKes" DECIMAL(14,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LeadCreditPack_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LeadCredit_organisationId_key" ON "LeadCredit"("organisationId");
CREATE INDEX "LeadCreditTransaction_organisationId_createdAt_idx" ON "LeadCreditTransaction"("organisationId", "createdAt");
CREATE INDEX "LeadCreditTransaction_leadCreditId_createdAt_idx" ON "LeadCreditTransaction"("leadCreditId", "createdAt");
CREATE INDEX "LeadCreditTransaction_type_createdAt_idx" ON "LeadCreditTransaction"("type", "createdAt");
ALTER TABLE "LeadCredit" ADD CONSTRAINT "LeadCredit_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadCreditTransaction" ADD CONSTRAINT "LeadCreditTransaction_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadCreditTransaction" ADD CONSTRAINT "LeadCreditTransaction_leadCreditId_fkey"
FOREIGN KEY ("leadCreditId") REFERENCES "LeadCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "LeadCreditPack" ("id", "credits", "priceKes", "active", "sortOrder", "createdAt", "updatedAt") VALUES
('lead-pack-5', 5, 1750.00, true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('lead-pack-10', 10, 3000.00, true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('lead-pack-25', 25, 6250.00, true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
