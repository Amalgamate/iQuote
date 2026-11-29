CREATE TABLE "MarketplaceProfile" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'SUPPLIER',
    "verificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "displayName" TEXT,
    "description" TEXT,
    "serviceCategories" JSONB NOT NULL DEFAULT '[]',
    "coverageAreas" JSONB NOT NULL DEFAULT '[]',
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "website" TEXT,
    "logoUrl" TEXT,
    "capacityPerMonth" INTEGER,
    "pilotCohort" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "verifiedBy" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplaceProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketplaceProfile_organisationId_key" ON "MarketplaceProfile"("organisationId");
CREATE INDEX "MarketplaceProfile_role_verificationStatus_idx" ON "MarketplaceProfile"("role", "verificationStatus");
CREATE INDEX "MarketplaceProfile_pilotCohort_verificationStatus_idx" ON "MarketplaceProfile"("pilotCohort", "verificationStatus");

ALTER TABLE "MarketplaceProfile"
ADD CONSTRAINT "MarketplaceProfile_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
