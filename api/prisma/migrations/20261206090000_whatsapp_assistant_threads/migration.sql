CREATE TABLE "WhatsAppAssistantThread" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WhatsAppAssistantThread_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsAppAssistantThread_organisationId_phone_key" ON "WhatsAppAssistantThread"("organisationId", "phone");
CREATE INDEX "WhatsAppAssistantThread_organisationId_updatedAt_idx" ON "WhatsAppAssistantThread"("organisationId", "updatedAt");
ALTER TABLE "WhatsAppAssistantThread" ADD CONSTRAINT "WhatsAppAssistantThread_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
