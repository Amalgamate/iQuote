-- Generic public request table for every industry scope.
CREATE TABLE IF NOT EXISTS "ScopeEnquiry" (
    "id" TEXT NOT NULL,
    "organisationId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "eventDate" TEXT,
    "detail" TEXT,
    "extra" TEXT,
    "attachmentUrl" TEXT,
    "source" TEXT NOT NULL DEFAULT 'DIRECT',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "aiStatus" TEXT NOT NULL DEFAULT 'NONE',
    "aiDraft" JSONB,
    "aiDraftError" TEXT,
    "aiDraftLogId" TEXT,
    "aiDraftedAt" TIMESTAMP(3),
    "aiDraftTokens" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ScopeEnquiry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ScopeEnquiry_reference_key" ON "ScopeEnquiry"("reference");
CREATE INDEX IF NOT EXISTS "ScopeEnquiry_organisationId_createdAt_idx" ON "ScopeEnquiry"("organisationId", "createdAt");
CREATE INDEX IF NOT EXISTS "ScopeEnquiry_organisationId_scope_status_idx" ON "ScopeEnquiry"("organisationId", "scope", "status");
CREATE INDEX IF NOT EXISTS "ScopeEnquiry_organisationId_aiStatus_idx" ON "ScopeEnquiry"("organisationId", "aiStatus");
