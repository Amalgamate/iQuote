CREATE TABLE "IndustryPack" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "matchKeywords" JSONB NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "IndustryPack_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IndustryPackItem" (
  "id" TEXT NOT NULL,
  "packId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "subcategory" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'SERVICE',
  "unit" TEXT NOT NULL DEFAULT 'job',
  "defaultPrice" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "description" TEXT,
  "publisher" TEXT,
  "gradeLevel" TEXT,
  "source" TEXT NOT NULL DEFAULT 'SYSTEM',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IndustryPackItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IndustryPackTemplate" (
  "id" TEXT NOT NULL,
  "packId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "workflow" TEXT NOT NULL,
  "lineItems" JSONB NOT NULL,
  "defaultNotes" TEXT,
  "defaultTerms" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IndustryPackTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IndustryPack_slug_key" ON "IndustryPack"("slug");
CREATE INDEX "IndustryPackItem_packId_category_idx" ON "IndustryPackItem"("packId", "category");
CREATE INDEX "IndustryPackTemplate_packId_idx" ON "IndustryPackTemplate"("packId");

ALTER TABLE "IndustryPackItem"
  ADD CONSTRAINT "IndustryPackItem_packId_fkey"
  FOREIGN KEY ("packId") REFERENCES "IndustryPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "IndustryPackTemplate"
  ADD CONSTRAINT "IndustryPackTemplate_packId_fkey"
  FOREIGN KEY ("packId") REFERENCES "IndustryPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;
