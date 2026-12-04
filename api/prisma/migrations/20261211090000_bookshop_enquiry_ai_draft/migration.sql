-- AlterTable
ALTER TABLE "BookshopEnquiry"
  ADD COLUMN IF NOT EXISTS "aiStatus" TEXT NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "aiDraft" JSONB,
  ADD COLUMN IF NOT EXISTS "aiDraftError" TEXT,
  ADD COLUMN IF NOT EXISTS "aiDraftLogId" TEXT,
  ADD COLUMN IF NOT EXISTS "aiDraftedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "aiDraftTokens" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BookshopEnquiry_bookshopOrgId_aiStatus_idx" ON "BookshopEnquiry"("bookshopOrgId", "aiStatus");
