-- QL-1.1: one-off backfill. Marks older versions SUPERSEDED when a newer version of the same
-- quote has already been sent. Idempotent: re-running changes nothing.
--
-- RUN ONLY AFTER ALL OF THESE ARE DEPLOYED:
--   1. migrations 20261217090000_quote_superseded_status and 20261217090100_quote_superseded_columns
--   2. the server change (send handler supersedes; dashboards/reports exclude SUPERSEDED)
--   3. the web change (SUPERSEDED badge, list filter, public page message)
-- Otherwise the old UI will show rows with an unknown status.
--
--   psql "$DATABASE_URL" -f scripts/quote-superseded-backfill.sql
--
-- Compare "rows_to_supersede" with section 3 of scripts/quote-lifecycle-baseline.sql. They must match.

BEGIN;

CREATE TEMP TABLE _qs_stale ON COMMIT DROP AS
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
SELECT l."id" AS quote_id, p.pub_id
FROM lineage l
JOIN published p ON p.root_id = l.root_id
WHERE l."id" <> p.pub_id
  AND l."version" < p.pub_version
  AND l."status" IN ('SENT', 'VIEWED');

SELECT count(*) AS rows_to_supersede FROM _qs_stale;

UPDATE "Quote" q
SET "status" = 'SUPERSEDED',
    "supersededAt" = now(),
    "supersededByQuoteId" = s.pub_id
FROM _qs_stale s
WHERE q."id" = s.quote_id
  AND q."status" IN ('SENT', 'VIEWED');

-- Only SENT and VIEWED rows are ever changed (see the status filter in both the temp table and the
-- UPDATE above), so APPROVED, DECLINED and EXPIRED rows are untouched by construction.

COMMIT;
