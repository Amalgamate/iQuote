ALTER TABLE "RFQ" ADD COLUMN "archivedAt" TIMESTAMP(3);

CREATE INDEX "RFQ_archivedAt_createdAt_idx" ON "RFQ"("archivedAt", "createdAt");
