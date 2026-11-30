CREATE TABLE "PriceList" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "discountType" TEXT NOT NULL,
    "discountValue" DECIMAL(14,2) NOT NULL,
    "minOrderValue" DECIMAL(14,2),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceList_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Quote" ADD COLUMN "priceListId" TEXT;
ALTER TABLE "QuoteLine" ADD COLUMN "baseUnitPrice" DECIMAL(14,2);

CREATE UNIQUE INDEX "PriceList_organisationId_name_key" ON "PriceList"("organisationId", "name");
CREATE INDEX "PriceList_organisationId_active_idx" ON "PriceList"("organisationId", "active");
CREATE INDEX "Quote_priceListId_idx" ON "Quote"("priceListId");

ALTER TABLE "PriceList" ADD CONSTRAINT "PriceList_organisationId_fkey"
    FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_priceListId_fkey"
    FOREIGN KEY ("priceListId") REFERENCES "PriceList"("id") ON DELETE SET NULL ON UPDATE CASCADE;
