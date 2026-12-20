ALTER TABLE "ServiceItem"
ADD COLUMN "marketplaceListed" BOOLEAN NOT NULL DEFAULT false;

UPDATE "ServiceItem"
SET "marketplaceListed" = true
WHERE "active" = true
  AND "organisationId" IN (
    SELECT "organisationId"
    FROM "MarketplaceProfile"
    WHERE "role" IN ('SUPPLIER', 'BOTH')
      AND "verificationStatus" = 'VERIFIED'
  );

CREATE INDEX "ServiceItem_organisationId_active_marketplaceListed_idx"
ON "ServiceItem"("organisationId", "active", "marketplaceListed");
