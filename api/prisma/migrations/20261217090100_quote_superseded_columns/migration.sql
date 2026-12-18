-- STAGED FILE. Move to: api/prisma/migrations/20261217090100_quote_superseded_columns/migration.sql
-- (rename this file to migration.sql inside that new folder)
--
-- QL-1.1 (step 2 of 2): chain pointers for superseded quote versions.
-- Matches the Quote.supersededAt / supersededByQuoteId fields and the "QuoteSupersededBy"
-- self-relation added to api/prisma/schema.prisma.
-- No data is changed here. The backfill is a separate script (scripts/quote-superseded-backfill.sql)
-- to be run only after the server and web changes are deployed.
ALTER TABLE "Quote" ADD COLUMN "supersededAt" TIMESTAMP(3),
ADD COLUMN "supersededByQuoteId" TEXT;

ALTER TABLE "Quote" ADD CONSTRAINT "Quote_supersededByQuoteId_fkey"
  FOREIGN KEY ("supersededByQuoteId") REFERENCES "Quote"("id") ON DELETE SET NULL ON UPDATE CASCADE;
