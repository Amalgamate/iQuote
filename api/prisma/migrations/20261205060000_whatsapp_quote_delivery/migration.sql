ALTER TABLE "BookshopEnquiry" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'DIRECT';

CREATE TABLE "WhatsAppConnection" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "authStateCiphertext" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DISCONNECTED',
    "phoneNumber" TEXT,
    "lastError" TEXT,
    "connectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WhatsAppConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WhatsAppDelivery" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "recipientPhone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "providerId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WhatsAppDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WhatsAppConnection_organisationId_key" ON "WhatsAppConnection"("organisationId");
CREATE INDEX "WhatsAppDelivery_organisationId_createdAt_idx" ON "WhatsAppDelivery"("organisationId", "createdAt");
CREATE INDEX "WhatsAppDelivery_quoteId_createdAt_idx" ON "WhatsAppDelivery"("quoteId", "createdAt");
ALTER TABLE "WhatsAppConnection" ADD CONSTRAINT "WhatsAppConnection_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppDelivery" ADD CONSTRAINT "WhatsAppDelivery_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WhatsAppDelivery" ADD CONSTRAINT "WhatsAppDelivery_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
