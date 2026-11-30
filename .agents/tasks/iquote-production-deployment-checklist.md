# iQuote — Production Deployment Checklist
*Phase 1 + Phase 2.1 release*
*Prepared: November 2026*

> **Historical initial-release checklist.** Do not run these numbered steps as a current deployment procedure. Current releases use `deploy/deploy.sh`, which builds the new API image, applies migrations from that image, seeds missing legacy industry packs, then starts the new containers. The production migration baseline/backup-and-restore gate still needs independent verification; do not run `migrate resolve` or deploy production migrations until that gate is cleared.

---

## Pre-deployment: Do these ONCE on the production server

These only need to be done once to establish the Prisma migration baseline.
After this, future deployments use `prisma migrate deploy` normally.

### Step 1 — SSH to production server
```bash
ssh production
cd /srv/iquote/api
```

### Step 2 — Take a backup FIRST (non-negotiable)
```bash
docker compose --env-file ../.env.prod exec iquote-db \
  pg_dump -U iquote iquote > /srv/backups/iquote-pre-migration-$(date +%Y%m%d-%H%M%S).sql
```
Verify the backup file exists and has size > 0 before continuing.

### Step 3 — Mark all 43 existing migrations as applied (baseline)
Run each of these. They mark migrations as "already applied" without
running their SQL — safe because the schema already matches.

```bash
docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119000000_init

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119010000_tenant_consistency

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119020000_quote_delivery

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119030000_stage10_scaling

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119035000_stage15_team_mfa

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119040000_jobs_and_financial_records

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119050000_superadmin_mfa_sessions

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119060000_workspace_lifecycle

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119070000_superadmin_audit_log

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119080000_superadmin_mfa_enforcement

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119090000_webhook_processing_status

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119100000_payment_idempotency

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119110000_job_activity_history

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119120000_customer_job_progress

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119130000_invoice_reconciliation

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261119140000_job_attachments

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120100000_ncba_subscription_billing

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120110000_superadmin_plan_pricing

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120120000_pwa_notifications_quote_chatter

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120130000_invoice_mpesa_collection

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120140000_invoice_mpesa_attempt_guard

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120150000_payment_receipt_number

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120160000_payment_refund_ledger

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120170000_payment_allocation_ledger

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120180000_deposit_rules_receipt_delivery

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261120190000_platform_ncba_config

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261122223710_logo_dimensions

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261126100000_organisation_website

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261126120000_trial_usage_counters

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261127100000_quote_revision_publication

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261127130000_workspace_archive

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261127140000_document_design

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261127150000_invoice_delivery

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261128000000_product_catalog_expansion

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261128110000_session_device_slots

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261128140000_workspace_suspension_code

docker compose --env-file ../.env.prod exec api \
  npx prisma migrate resolve --applied 20261129010000_delivery_suppressed_at
```

### Step 4 — Verify baseline is set
```bash
docker compose --env-file ../.env.prod exec api npx prisma migrate status
```
Expected output: all migrations listed as "Applied". No "Pending" migrations.

---

## Deployment: Deploy Phase 1 + 2.1 code

### Step 5 — Pull latest code
```bash
cd /srv/iquote
git pull origin main
```
Expected: pulls all Phase 1 + 2.1 commits.

### Step 6 — Update .env.prod with new variables
Edit `/srv/iquote/.env.prod` and add these new entries if not already present:

```bash
nano /srv/iquote/.env.prod
```

Add:
```
# Ollama AI (Phase 1.2) — set OLLAMA_BASE_URL to your Ollama server
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3

# AWS Textract OCR (Phase 1.3) — Snap to Quote
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=ap-south-1
AWS_TEXTRACT_BUCKET=

# Document design and PDF features
DOCUMENT_DESIGN_ENABLED=1
SERVER_PDF_ENABLED=1
EMAIL_PDF_ATTACH_ENABLED=1
```

> Note: AWS credentials are only needed when Snap to Quote is activated.
> Ollama must be running on the server for AI drafting to work.

### Step 7 — Run new migrations (6 new migrations since last deploy)
```bash
docker compose --env-file ../.env.prod exec api npx prisma migrate deploy
```
This will apply these 6 new migrations in order:
- `20261130000000_multi_org_membership`
- `20261130010000_supplier_archived_at`
- `20261130020000_industry_pack_tables`
- `20261130030000_ai_draft_log`
- `20261130040000_membership_invited_by`
- `20261130050000_document_upload_quota`
- `20261201000000_marketplace_profile`

Expected output: "7 migrations applied."

### Step 8 — Seed industry packs into the new tables (historical manual procedure)
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod \
  run --rm --no-deps -T api node dist/seed-industry-packs.js
```
Current deployments run this idempotent seed automatically from the newly built image after migrations. It fills missing legacy packs without overwriting existing pack data. Phase 5 vertical packs are inserted by their migration.

### Step 9 — Rebuild and deploy containers
```bash
cd /srv/iquote
sg docker -c "bash deploy/deploy.sh"
```
Or manually:
```bash
docker compose --env-file .env.prod build --no-cache api web
docker compose --env-file .env.prod up -d
```

### Step 10 — Verify containers are healthy
```bash
docker compose --env-file .env.prod ps
```
Expected: iquote-db, iquote-api, iquote-web all showing "healthy" or "Up".

---

## Post-deployment verification

### Step 11 — Smoke test the live site
```bash
# API health check
curl -s https://iquote.trendscore.co.ke/api/health | head -c 100

# Public industry types (Phase 1.5)
curl -s https://iquote.trendscore.co.ke/api/public/industry-types | head -c 200
```

### Step 12 — Manual checks in browser
Log into https://iquote.trendscore.co.ke and verify:

- [ ] Can create a quote with line items
- [ ] Product catalogue shows new metadata fields (SKU, ISBN, gradeLevel, etc.)
- [ ] Bookshop business type shows 55+ preloaded products
- [ ] "Suppliers" appears in workspace navigation (Growth plan)
- [ ] Business type dropdown includes new types (Bookshop, Hardware, Pharmacy, etc.)
- [ ] Starter plan user cannot access Jobs or Reports (gets upgrade prompt)
- [ ] AI Draft button appears in quote editor (Growth plan)
- [ ] Marketplace section visible in navigation

### Step 13 — Superadmin checks
Log into superadmin dashboard and verify:

- [ ] Industry packs management visible
- [ ] Marketplace profiles tab visible
- [ ] Existing workspaces still work normally

---

## Rollback procedure (if anything goes wrong)

```bash
# Stop containers
docker compose --env-file .env.prod down

# Restore database from backup
docker compose --env-file .env.prod up -d iquote-db
cat /srv/backups/iquote-pre-migration-*.sql | \
  docker compose --env-file .env.prod exec -T iquote-db psql -U iquote iquote

# Revert code to previous commit
git checkout <previous-commit-hash>

# Rebuild and restart
sg docker -c "bash deploy/deploy.sh"
```

---

## ⚠️ Important notes

1. **`prisma db push` is PROHIBITED on production** from this point forward.
   Always use `prisma migrate deploy`. The baseline is now set.

2. **Ollama must be running** on the server before the AI Draft feature works.
   Check with: `curl http://localhost:11434/api/tags`

3. **AWS credentials** for Snap to Quote can be added later —
   the feature will return a friendly error until configured.

4. **NCBA** is not yet activated — M-Pesa billing and invoice collection
   will not work until merchant activation is complete.

5. **Wildcard SSL** (`*.trendscore.co.ke`) still needs the DNS TXT record
   via the Cloudoon panel.

---

*Report issues to `.agents/tasks/` as a new file.*
