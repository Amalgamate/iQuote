-- CreateTable
CREATE TABLE "MarketplaceProposal" (
    "id" TEXT NOT NULL,
    "rfqId" TEXT NOT NULL,
    "supplierOrgId" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "lineItems" JSONB NOT NULL,
    "notes" TEXT,
    "timeline" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "subtotal" DECIMAL(14,2) NOT NULL,
    "taxTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplaceProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProposalRevision" (
    "id" TEXT NOT NULL,
    "proposalId" TEXT NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "lineItems" JSONB NOT NULL,
    "notes" TEXT,
    "timeline" TEXT,
    "subtotal" DECIMAL(14,2) NOT NULL,
    "taxTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedBy" TEXT NOT NULL,

    CONSTRAINT "ProposalRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketplaceAudit" (
    "id" TEXT NOT NULL,
    "rfqId" TEXT,
    "organisationId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketplaceAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "rfqId" TEXT,
    "supplierOrgId" TEXT NOT NULL,
    "proposalId" TEXT,
    "poNumber" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "lineItems" JSONB NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "subtotal" DECIMAL(14,2) NOT NULL,
    "taxTotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "deliveryAddress" TEXT,
    "requiredBy" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledgedAt" TIMESTAMP(3),
    "fulfilledAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "POSequence" (
    "organisationId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "nextNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "POSequence_pkey" PRIMARY KEY ("organisationId","year")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceProposal_invitationId_key" ON "MarketplaceProposal"("invitationId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceProposal_rfqId_supplierOrgId_key" ON "MarketplaceProposal"("rfqId", "supplierOrgId");

-- CreateIndex
CREATE INDEX "MarketplaceProposal_rfqId_status_idx" ON "MarketplaceProposal"("rfqId", "status");

-- CreateIndex
CREATE INDEX "MarketplaceProposal_supplierOrgId_status_idx" ON "MarketplaceProposal"("supplierOrgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ProposalRevision_proposalId_revisionNumber_key" ON "ProposalRevision"("proposalId", "revisionNumber");

-- CreateIndex
CREATE INDEX "ProposalRevision_proposalId_revisionNumber_idx" ON "ProposalRevision"("proposalId", "revisionNumber");

-- CreateIndex
CREATE INDEX "MarketplaceAudit_rfqId_createdAt_idx" ON "MarketplaceAudit"("rfqId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketplaceAudit_organisationId_createdAt_idx" ON "MarketplaceAudit"("organisationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrder_organisationId_poNumber_key" ON "PurchaseOrder"("organisationId", "poNumber");

-- CreateIndex
CREATE INDEX "PurchaseOrder_organisationId_status_idx" ON "PurchaseOrder"("organisationId", "status");

-- CreateIndex
CREATE INDEX "PurchaseOrder_supplierOrgId_status_idx" ON "PurchaseOrder"("supplierOrgId", "status");

-- AddForeignKey
ALTER TABLE "MarketplaceProposal" ADD CONSTRAINT "MarketplaceProposal_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceProposal" ADD CONSTRAINT "MarketplaceProposal_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "RFQInvitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalRevision" ADD CONSTRAINT "ProposalRevision_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "MarketplaceProposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "POSequence" ADD CONSTRAINT "POSequence_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
