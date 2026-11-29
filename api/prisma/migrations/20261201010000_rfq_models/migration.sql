CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

CREATE TABLE "RFQ" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "location" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "budgetAmount" DECIMAL(14, 2),
    "budgetVisible" BOOLEAN NOT NULL DEFAULT false,
    "deadline" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RFQ_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RFQLineItem" (
    "id" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12, 3) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'unit',
    "specification" TEXT,
    "sortPosition" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RFQLineItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RFQInvitation" (
    "id" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "providerOrganisationId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "declinedAt" TIMESTAMP(3),
    "expiredAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "RFQInvitation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RFQ_organisationId_status_idx" ON "RFQ"("organisationId", "status");
CREATE INDEX "RFQ_status_deadline_idx" ON "RFQ"("status", "deadline");
CREATE INDEX "RFQLineItem_rfqId_sortPosition_idx" ON "RFQLineItem"("rfqId", "sortPosition");
CREATE UNIQUE INDEX "RFQInvitation_rfqId_providerOrganisationId_key" ON "RFQInvitation"("rfqId", "providerOrganisationId");
CREATE INDEX "RFQInvitation_providerOrganisationId_status_idx" ON "RFQInvitation"("providerOrganisationId", "status");
CREATE INDEX "RFQInvitation_rfqId_status_idx" ON "RFQInvitation"("rfqId", "status");

ALTER TABLE "RFQ"
ADD CONSTRAINT "RFQ_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RFQLineItem"
ADD CONSTRAINT "RFQLineItem_rfqId_fkey"
FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RFQInvitation"
ADD CONSTRAINT "RFQInvitation_rfqId_fkey"
FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RFQInvitation"
ADD CONSTRAINT "RFQInvitation_providerOrganisationId_fkey"
FOREIGN KEY ("providerOrganisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "RFQInvitation"
ADD CONSTRAINT "RFQInvitation_providerProfileId_fkey"
FOREIGN KEY ("providerProfileId") REFERENCES "MarketplaceProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
