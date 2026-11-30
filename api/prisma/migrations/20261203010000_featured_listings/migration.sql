ALTER TABLE "MarketplaceProfile" ADD COLUMN "premiumUntil" TIMESTAMP(3);

CREATE TABLE "FeaturedListing" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "category" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3) NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 10,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "grantedBy" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "revokeReason" TEXT,
    "paymentRef" TEXT,
    "monthlyFeeKes" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeaturedListing_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FeaturedListing_organisationId_active_endDate_idx" ON "FeaturedListing"("organisationId", "active", "endDate");
CREATE INDEX "FeaturedListing_category_active_endDate_priority_idx" ON "FeaturedListing"("category", "active", "endDate", "priority");
ALTER TABLE "FeaturedListing" ADD CONSTRAINT "FeaturedListing_organisationId_fkey"
FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
