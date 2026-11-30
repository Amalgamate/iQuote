-- CreateTable
CREATE TABLE IF NOT EXISTS "BookshopEnquiry" (
    "id" TEXT NOT NULL,
    "bookshopOrgId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "parentName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "schoolName" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "instructions" TEXT,
    "attachmentUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookshopEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateUniqueIndex
CREATE UNIQUE INDEX IF NOT EXISTS "BookshopEnquiry_reference_key" ON "BookshopEnquiry"("reference");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookshopEnquiry_bookshopOrgId_createdAt_idx" ON "BookshopEnquiry"("bookshopOrgId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookshopEnquiry_status_createdAt_idx" ON "BookshopEnquiry"("status", "createdAt");
