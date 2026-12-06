-- CreateTable
CREATE TABLE "GuestSourcingRequest" (
    "id" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "name" TEXT,
    "rfqId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "source" TEXT NOT NULL DEFAULT 'MARKETPLACE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestSourcingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestSourcingRequest_rfqId_key" ON "GuestSourcingRequest"("rfqId");

-- CreateIndex
CREATE INDEX "GuestSourcingRequest_status_createdAt_idx" ON "GuestSourcingRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "GuestSourcingRequest_email_idx" ON "GuestSourcingRequest"("email");

-- CreateIndex
CREATE INDEX "GuestSourcingRequest_phone_idx" ON "GuestSourcingRequest"("phone");

-- AddForeignKey
ALTER TABLE "GuestSourcingRequest" ADD CONSTRAINT "GuestSourcingRequest_rfqId_fkey" FOREIGN KEY ("rfqId") REFERENCES "RFQ"("id") ON DELETE SET NULL ON UPDATE CASCADE;
