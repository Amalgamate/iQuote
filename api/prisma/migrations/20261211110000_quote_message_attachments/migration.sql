-- Files shared inside a quote conversation (quote editor sidebar and the
-- public quote/job thread). Bytes live on disk under a random storage key;
-- only the metadata is stored here.
CREATE TABLE "QuoteMessageAttachment" (
  "id" TEXT NOT NULL,
  "quoteMessageId" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "originalFilename" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "uploadedBy" TEXT NOT NULL,
  "uploaderName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuoteMessageAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QuoteMessageAttachment_storageKey_key"
ON "QuoteMessageAttachment"("storageKey");
CREATE INDEX "QuoteMessageAttachment_quoteMessageId_createdAt_idx"
ON "QuoteMessageAttachment"("quoteMessageId", "createdAt");
ALTER TABLE "QuoteMessageAttachment"
ADD CONSTRAINT "QuoteMessageAttachment_quoteMessageId_fkey"
FOREIGN KEY ("quoteMessageId") REFERENCES "QuoteMessage"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
