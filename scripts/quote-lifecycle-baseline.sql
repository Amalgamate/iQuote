-- QL-0.3: quote lifecycle baseline. READ-ONLY. Run before any Phase 1 deploy and save the output in the PR.
--   psql "$DATABASE_URL" -f scripts/quote-lifecycle-baseline.sql
-- Chain model (from migration 20261127100000_quote_revision_publication):
--   root quote = parentQuoteId IS NULL; each revision points at the row before it.
--   root."publishedVersionId" = the version the customer's public link shows.

\echo '== 1. Quotes by status =='
SELECT "status", count(*) AS quotes
FROM "Quote"
GROUP BY "status"
ORDER BY "status";

\echo '== 2. Version chains: size and how many non-draft versions each has =='
WITH RECURSIVE lineage AS (
  SELECT q."id" AS root_id, q."id", q."version", q."status"
  FROM "Quote" q
  WHERE q."parentQuoteId" IS NULL
  UNION ALL
  SELECT l.root_id, c."id", c."version", c."status"
  FROM "Quote" c
  JOIN "Quote" p ON c."parentQuoteId" = p."id"
  JOIN lineage l ON l."id" = p."id"
), chain AS (
  SELECT root_id,
         count(*) AS versions,
         count(*) FILTER (WHERE "status" <> 'DRAFT') AS non_draft_versions,
         count(*) FILTER (WHERE "status" = 'DRAFT' AND "version" > 1) AS open_draft_revisions
  FROM lineage
  GROUP BY root_id
)
SELECT
  count(*)                                              AS chains,
  count(*) FILTER (WHERE versions > 1)                  AS chains_with_revisions,
  count(*) FILTER (WHERE non_draft_versions > 1)        AS chains_with_more_than_one_sent_version,
  count(*) FILTER (WHERE open_draft_revisions > 1)      AS chains_with_duplicate_open_drafts
FROM chain;

\echo '== 3. Stale rows the QL-1.1 backfill would mark SUPERSEDED (older version still SENT or VIEWED) =='
WITH RECURSIVE lineage AS (
  SELECT q."id" AS root_id, q."id", q."version", q."status"
  FROM "Quote" q
  WHERE q."parentQuoteId" IS NULL
  UNION ALL
  SELECT l.root_id, c."id", c."version", c."status"
  FROM "Quote" c
  JOIN "Quote" p ON c."parentQuoteId" = p."id"
  JOIN lineage l ON l."id" = p."id"
), published AS (
  SELECT r."id" AS root_id, pub."id" AS pub_id, pub."version" AS pub_version
  FROM "Quote" r
  JOIN "Quote" pub ON pub."id" = r."publishedVersionId"
  WHERE r."parentQuoteId" IS NULL
)
SELECT count(*) AS stale_rows_to_supersede
FROM lineage l
JOIN published p ON p.root_id = l.root_id
WHERE l."id" <> p.pub_id
  AND l."version" < p.pub_version
  AND l."status" IN ('SENT', 'VIEWED');

\echo '== 4. APPROVED quotes that already have a later revision (QL-1.3 risk) =='
SELECT count(*) AS approved_with_later_revision
FROM "Quote" a
WHERE a."status" = 'APPROVED'
  AND EXISTS (SELECT 1 FROM "Quote" c WHERE c."parentQuoteId" = a."id");

\echo '== 5. APPROVED quotes that already have an invoice or a job (revising these must be blocked) =='
SELECT
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Invoice" i WHERE i."sourceQuoteId" = a."id")) AS approved_with_invoice,
  count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Job" j WHERE j."quoteId" = a."id"))         AS approved_with_job
FROM "Quote" a
WHERE a."status" = 'APPROVED';

\echo '== 6. Roots whose publishedVersionId is missing or points at a DRAFT =='
SELECT count(*) AS roots_with_bad_published_pointer
FROM "Quote" r
LEFT JOIN "Quote" pub ON pub."id" = r."publishedVersionId"
WHERE r."parentQuoteId" IS NULL
  AND r."status" <> 'DRAFT'
  AND (r."publishedVersionId" IS NULL OR pub."status" = 'DRAFT');
