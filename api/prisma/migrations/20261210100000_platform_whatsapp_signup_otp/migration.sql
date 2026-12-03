ALTER TABLE "User"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

CREATE TABLE "PlatformWhatsAppConnection" (
  "organisationId" TEXT NOT NULL DEFAULT 'platform',
  "authStateCiphertext" TEXT,
  "status" TEXT NOT NULL DEFAULT 'DISCONNECTED',
  "assistantEnabled" BOOLEAN NOT NULL DEFAULT false,
  "phoneNumber" TEXT,
  "lastError" TEXT,
  "connectedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformWhatsAppConnection_pkey" PRIMARY KEY ("organisationId")
);

ALTER TABLE "SignupVerification"
  ADD COLUMN "phone" TEXT,
  ADD COLUMN "phoneCodeHash" TEXT,
  ADD COLUMN "phoneExpiresAt" TIMESTAMP(3),
  ADD COLUMN "phoneVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "phoneAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "phoneLastSentAt" TIMESTAMP(3);
