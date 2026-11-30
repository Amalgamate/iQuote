-- Reserve ACKNOWLEDGED for buyer receipt confirmation. Preserve the existing
-- supplier-accepted meaning under the explicit ACCEPTED status.
UPDATE "PurchaseOrder"
SET "status" = 'ACCEPTED'
WHERE "status" = 'ACKNOWLEDGED';

ALTER TABLE "PurchaseOrder"
ADD COLUMN "receivedAt" TIMESTAMP(3);

ALTER TABLE "Invoice"
ADD COLUMN "sourcePurchaseOrderId" TEXT;

CREATE UNIQUE INDEX "Invoice_sourcePurchaseOrderId_key"
ON "Invoice"("sourcePurchaseOrderId");

ALTER TABLE "Invoice"
ADD CONSTRAINT "Invoice_sourcePurchaseOrderId_fkey"
FOREIGN KEY ("sourcePurchaseOrderId") REFERENCES "PurchaseOrder"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PODeliveryAttachment" (
  "id" TEXT NOT NULL,
  "deliveryId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "uploadedBy" TEXT NOT NULL,
  "uploaderName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PODeliveryAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PODeliveryAttachment_storageKey_key"
ON "PODeliveryAttachment"("storageKey");
CREATE INDEX "PODeliveryAttachment_deliveryId_createdAt_idx"
ON "PODeliveryAttachment"("deliveryId", "createdAt");
ALTER TABLE "PODeliveryAttachment"
ADD CONSTRAINT "PODeliveryAttachment_deliveryId_fkey"
FOREIGN KEY ("deliveryId") REFERENCES "PODelivery"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MarketplaceDispute" (
  "id" TEXT NOT NULL,
  "purchaseOrderId" TEXT NOT NULL,
  "raisedByOrganisationId" TEXT NOT NULL,
  "raisedByUserId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketplaceDispute_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarketplaceDispute_purchaseOrderId_status_idx"
ON "MarketplaceDispute"("purchaseOrderId", "status");
CREATE INDEX "MarketplaceDispute_status_updatedAt_idx"
ON "MarketplaceDispute"("status", "updatedAt");
CREATE INDEX "MarketplaceDispute_raisedByOrganisationId_createdAt_idx"
ON "MarketplaceDispute"("raisedByOrganisationId", "createdAt");
ALTER TABLE "MarketplaceDispute"
ADD CONSTRAINT "MarketplaceDispute_purchaseOrderId_fkey"
FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketplaceDispute"
ADD CONSTRAINT "MarketplaceDispute_raisedByOrganisationId_fkey"
FOREIGN KEY ("raisedByOrganisationId") REFERENCES "Organisation"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MarketplaceDisputeMessage" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "authorUserId" TEXT NOT NULL,
  "authorOrganisationId" TEXT,
  "authorName" TEXT NOT NULL,
  "authorRole" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketplaceDisputeMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarketplaceDisputeMessage_disputeId_createdAt_idx"
ON "MarketplaceDisputeMessage"("disputeId", "createdAt");
ALTER TABLE "MarketplaceDisputeMessage"
ADD CONSTRAINT "MarketplaceDisputeMessage_disputeId_fkey"
FOREIGN KEY ("disputeId") REFERENCES "MarketplaceDispute"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MarketplaceDisputeAttachment" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "uploadedBy" TEXT NOT NULL,
  "uploaderName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketplaceDisputeAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketplaceDisputeAttachment_storageKey_key"
ON "MarketplaceDisputeAttachment"("storageKey");
CREATE INDEX "MarketplaceDisputeAttachment_disputeId_createdAt_idx"
ON "MarketplaceDisputeAttachment"("disputeId", "createdAt");
ALTER TABLE "MarketplaceDisputeAttachment"
ADD CONSTRAINT "MarketplaceDisputeAttachment_disputeId_fkey"
FOREIGN KEY ("disputeId") REFERENCES "MarketplaceDispute"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
