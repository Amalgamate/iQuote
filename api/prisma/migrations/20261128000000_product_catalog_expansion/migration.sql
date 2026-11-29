-- AlterTable ServiceItem: Add product catalog fields
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "sku" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "isbn" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "publisher" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "subcategory" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "supplierName" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "supplierSku" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "costPrice" DECIMAL(14,2);
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "gradeLevel" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "variant" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "barcode" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "trackStock" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "stockQty" INTEGER;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "reorderLevel" INTEGER;

-- CreateTable Supplier
CREATE TABLE IF NOT EXISTS "Supplier" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "website" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Supplier_organisationId_name_key" ON "Supplier"("organisationId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Supplier_organisationId_active_idx" ON "Supplier"("organisationId", "active");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Supplier_organisationId_fkey'
    ) THEN
        ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
