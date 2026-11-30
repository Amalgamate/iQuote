CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "serviceItemId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT,
    "defaultPrice" DECIMAL(14,2) NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductVariant_serviceItemId_name_key" ON "ProductVariant"("serviceItemId", "name");
CREATE INDEX "ProductVariant_serviceItemId_idx" ON "ProductVariant"("serviceItemId");

ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_serviceItemId_fkey"
    FOREIGN KEY ("serviceItemId") REFERENCES "ServiceItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
