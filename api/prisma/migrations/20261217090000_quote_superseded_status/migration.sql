-- STAGED FILE. Move to: api/prisma/migrations/20261217090000_quote_superseded_status/migration.sql
-- (rename this file to migration.sql inside that new folder)
--
-- QL-1.1 (step 1 of 2): add the SUPERSEDED quote status.
-- Kept in its own migration because PostgreSQL cannot use a newly added enum value
-- inside the same transaction that adds it. Nothing sets this status yet; it is inert
-- until the send handler change (QL-1.1 server work) is deployed.
ALTER TYPE "QuoteStatus" ADD VALUE IF NOT EXISTS 'SUPERSEDED';
