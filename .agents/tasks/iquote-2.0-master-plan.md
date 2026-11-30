# iQuote 2.0 — Master Implementation Plan

> **Status:** Planning document. No code has been changed.
> **Source material verified:** `api/prisma/schema.prisma` (35 models), `api/src/index.ts` (~6,955 lines), `api/src/plans.ts`, `api/src/ai-quote.ts`, `api/src/industry-packs.ts`, all five audit reports, all marketplace design documents.
> **Date:** December 2026

---

## Explicit Product-Owner Decisions Required Before Work Starts

The following are unresolved contradictions or gaps that MUST receive a written decision before the affected phase begins. They are flagged again throughout this document.

| # | Decision | Impact | Required Before |
|---|---|---|---|
| PO-1 | Active org selection: `User.activeOrganisationId` vs `Session.activeOrganisationId` | Phase 0.4 design | Phase 0.4a |
| PO-2 | **DECIDED:** `Supplier` (tenant contact book) and `MarketplaceProfile` are two separate models. Rename to `SupplierContact` recommended but non-urgent. | — | Decided |
| PO-3a | Jobs/Reports/M-Pesa enforcement timing (run customer-impact query first) | Phase 0.2 go-live | Before Phase 0.2 go-live |
| PO-3b | Team-seat enforcement timing (blocked on Phase 0.4b invitation acceptance) | Phase 0.4b | After Phase 0.4b |
| PO-4 | Stage 12 demand validation GO/NARROW/STOP decision | Unlocks Phase 2 entirely — no calendar bypass | Before any Phase 2 work |
| PO-4a | What happens on a NARROW Stage 12 result? (re-scope, second pilot, or shrink scope) | Phase 2 planning | On NARROW result |
| PO-5 | AI provider: Anthropic Claude (recommended — existing tool schema is Anthropic format) | Phase 1.2 AI endpoint wiring | Before Phase 1.2 starts |
| PO-6 | OCR provider: deferred to validation spike (20-document benchmark, 80% accuracy gate) | Phase 1.3b only (1.3a is unblocked) | After spike |
| PO-7 | Transaction fee model — deferred to Phase 2 validation results | Phase 3 commercial architecture | After Phase 2 |
| PO-8 | Institutional procurement: Phase 4 or defer? Requires Stage 12-equivalent validation first | Phase 4 scope | After Phase 2 go-live |
| PO-9 | **DECIDED:** Customer portal accounts out of scope for 2.0. Personal buyers use `POST /api/auth/register` with `orgType=PERSONAL`. | — | Decided |
| PO-10 | **DECIDED:** Phase 0.1 must have 7 explicit numbered deliverables including verified test restore. `prisma db push` permanently prohibited against production. | Phase 0.1 | Immediate |
| PO-11 | Multi-owner organisations permitted (at least one OWNER required). Revised proposals use `revisionNumber` not withdraw-resubmit. `Organisation.ownerId` deprecated in Phase 0.4b. | Phase 0.4b and Phase 2.4 | Before Phase 0.4b |

---

## Architecture Overview

### Three Connected Experiences

```
iQuote Business (existing, enhanced)
  — Business workspace, quotation, jobs, invoicing, billing, teams
  — Available today; needs completion and hardening

iQuote Market (new — requires Stage 12 GO decision)
  — Buyer/supplier discovery, RFQs, proposals, awards, POs
  — Requires multi-org membership junction table
  — Requires cross-tenant MarketplaceProfile concept

iQuote Procurement (new — deferred to Phase 4)
  — Institutional buyers, multi-level approvals, budget authorisation
  — Requires Market layer to exist first
```

### Technology Stack (unchanged)
- Backend: Node.js 20 / Express 4 / TypeScript ESM / Prisma 5.22 / PostgreSQL 16
- Frontend: React 19 / Vite / TypeScript
- Auth: Opaque session tokens (SHA-256)
- Payments: NCBA M-Pesa STK Push
- Email: Resend
- Storage: Local filesystem `/app/uploads` volume (migration to object storage deferred)

---

## Phase 0 — Foundation Completion and Hardening

**Business objective:** Close all known gaps in the existing product before building anything new. The current product has paying-customer-blocking issues (credential setup, plan enforcement gap, migration/push discrepancy) that will compound if left unresolved.

**Estimated complexity:** M

**Completion definition:** All CI tests pass, production schema matches migration history, plan entitlements enforced for all features, all feature flags enabled in production.

---

### Phase 0.1 — Database Recovery, Drift Analysis, and Baseline Preparation

**Business objective:** Establish a known-good production schema floor before any further changes. `prisma migrate deploy` currently fails on production (noted in `MEMORY.md`). No Phase 0.4 work may be scheduled until all 7 deliverables below are checked.

**Seven explicit numbered deliverables (all required before Phase 0.4 begins):**

- [ ] **0.1.1** Run `prisma migrate status` against production; produce a written schema-diff report (`prisma migrate diff --from-url $PROD --to-schema-datamodel schema.prisma --script`), reviewed line by line. Store in `.agents/tasks/stage-reports/phase-0.1-drift-report.md`.
- [ ] **0.1.2** Take a `pg_dump` backup of production. Store separately from the application server. Retain for a minimum of 30 days.
- [ ] **0.1.3** Restore the `pg_dump` into a **separate scratch database** (not production). Verify row counts match across all tables. Document in `.agents/tasks/stage-reports/phase-0.1-restore-verification.md`.
- [ ] **0.1.4** Run all existing tests (`cd api && npx vitest run`) against the scratch database. All tests must pass.
- [ ] **0.1.5** Document the Prisma baseline-and-resolve procedure in `MEMORY.md`: baseline the existing schema as `00000000000000_baseline` migration marked applied (`prisma migrate resolve --applied`), then move forward with real migrations.
- [ ] **0.1.6** Add a CI check to `.github/workflows/ci.yml` that runs `prisma migrate status` and fails if any migrations are reported as unapplied or pending.
- [ ] **0.1.7** Document the permanent prohibition of `prisma db push` against production in `MEMORY.md`. All future schema changes must use `prisma migrate dev` (local) and `prisma migrate deploy` (production).

**Non-functional requirements:**
- Zero data loss. No destructive SQL.
- A dump that has never been restored is a file, not a backup. Deliverable 0.1.3 is mandatory.

**Database changes:** None (reconciliation only — no model changes).

**API changes:** None.

**Acceptance criteria:**
- 0.1.1: Written drift report exists. If drift found, baseline migration created and applied.
- 0.1.2: `pg_dump` file exists and size is nonzero.
- 0.1.3: Row counts on scratch database match production within ±0 rows.
- 0.1.4: `npx vitest run` exits with code 0 against scratch database.
- 0.1.5: `MEMORY.md` contains the baseline-and-resolve procedure.
- 0.1.6: CI workflow updated; a drift would cause the job to fail.
- 0.1.7: `MEMORY.md` contains the `db push` prohibition note.

**Dependencies:** None — this is prerequisite to everything.

**Risks:** Production schema may have columns that don't match migration SQL. Manual inspection of `information_schema.columns` against each migration required.

---

### Phase 0.2 — Plan Entitlement Enforcement

**Business objective:** Close the commercial inconsistency where Starter users receive Growth features (Jobs, Reports, M-Pesa customer collection) for free. This must be fixed before the pricing page is promoted.

**⚠️ FINDING CONFIRMED:** `plans.ts` declares `STARTER.jobs = false` and `STARTER.reports = false` and `STARTER.customerMpesa = false`, but zero routes in `api/src/index.ts` read these keys. This is not "tighten enforcement" — it is "enforce for the first time." Every existing Starter user currently using Jobs or Reports will lose access when enforcement is turned on.

**⚠️ PO-3a decision required before go-live (enforcement timing, affected-customer count).**

**Pre-Phase data query (run before this phase is approved for go-live):**
```sql
-- STARTER workspaces with at least one job
SELECT COUNT(DISTINCT j."organisationId") AS starter_orgs_with_jobs
FROM "Job" j JOIN "Subscription" s ON s."organisationId" = j."organisationId"
WHERE s.plan = 'STARTER';

-- STARTER workspaces with more than one team member
SELECT COUNT(*) FROM (
  SELECT u."organisationId"
  FROM "User" u JOIN "Subscription" s ON s."organisationId" = u."organisationId"
  WHERE s.plan = 'STARTER'
  GROUP BY u."organisationId" HAVING COUNT(*) > 1
) sub;

-- STARTER workspaces that have used M-Pesa customer payment
SELECT COUNT(DISTINCT i."organisationId") AS starter_orgs_with_mpesa
FROM "InvoicePaymentAttempt" ipa
JOIN "Invoice" i ON i.id = ipa."invoiceId"
JOIN "Subscription" s ON s."organisationId" = i."organisationId"
WHERE s.plan = 'STARTER';
```

**14-day notice requirement:** Send email to all affected Starter users 14 days before `PLAN_ENFORCEMENT_ENABLED` is set to `true` in production. Email must explain what is changing, when, and what plan to upgrade to.

**User story:** As a product owner, I need Starter users to be gated on the features they haven't paid for so that the pricing page is accurate and upgrade incentives work.

**Functional requirements:**
1. Add `PLAN_ENFORCEMENT_ENABLED` environment variable. Default `false` in existing deployments; `true` in new deployments. All enforcement gates check this flag.
2. Gate `GET /api/jobs` and `POST /api/jobs` on `featureAllowed(ent, 'jobs')`.
3. Gate `GET /api/reports` on `featureAllowed(ent, 'reports')`.
4. Gate `POST /api/invoices/:id/mpesa/stk` on `featureAllowed(ent, 'customerMpesa')`.
5. Gate team invitations beyond plan limit on `teamMembers` entitlement (**PO-3b only — deferred to Phase 0.4b, depends on C2 invitation acceptance fix**).
6. Return 403 with `PLAN_FEATURE_CODE` and `featureUnavailableMessage()` for all gates.
7. Confirm `web/src/api.ts` propagates `error.code` from response body to callers. The frontend must show upgrade prompts on 403 responses from these new gates (not generic error toasts).
8. Trialing workspaces retain Growth entitlements (no change to `entitlementsFor()` for `TRIALING` status).
9. Add reports pagination: `GET /api/reports?range=90d` (default 90 days); use `groupBy` aggregates instead of unbounded `findMany` (addresses R11 scalability risk).

**Non-functional requirements:** No data loss for Starter users who already have jobs/reports data. Gates only block new creation, not reading existing records.

**Existing functionality to reuse:** `featureAllowed()`, `featureUnavailableMessage()`, `PLAN_FEATURE_CODE`, `lowestPlanWith()` — all in `api/src/plans.ts`. Pattern already applied to custom email domain and templates.

**Database changes:** None. Add `PLAN_ENFORCEMENT_ENABLED` to `.env.prod.example`.

**API changes:**
- `POST /api/jobs` — add `featureAllowed(ent, 'jobs')` gate before job creation.
- `GET /api/reports` — add `featureAllowed(ent, 'reports')` gate; add `?range=` parameter.
- `POST /api/invoices/:id/mpesa/stk` — add `featureAllowed(ent, 'customerMpesa')` gate.

**Frontend changes:**
- `QuoteWorkspace.tsx` — handle 403 `PLAN_FEATURE_CODE` responses from jobs/reports/M-Pesa with upgrade modals.

**Acceptance criteria:**
- Starter plan user: `POST /api/jobs` returns 403 with `PLAN_FEATURE_UNAVAILABLE` code.
- Starter plan user: `GET /api/reports` returns 403.
- Trialing user: both succeed (Growth entitlements).
- Growth plan user: both succeed.
- `GET /api/reports` with no `range` parameter defaults to 90 days.
- `error.code` propagated to frontend; upgrade prompt shown.
- All existing `api/tests/plans.test.ts` tests pass.

**Dependencies:** Phase 0.1 (production schema stable). Data query run. PO-3a decision received.

---

### Phase 0.3 — Credential Setup and Feature Flag Activation

**Business objective:** Activate email delivery and subscription billing in production so the product can charge customers.

**Functional requirements:**
1. Configure `RESEND_API_KEY` and verified sender domain in production environment.
2. Activate NCBA merchant account for subscription billing and invoice collection.
3. Enable `DOCUMENT_DESIGN_ENABLED=1`, `SERVER_PDF_ENABLED=1`, `EMAIL_PDF_ATTACH_ENABLED=1` in production.
4. Verify end-to-end email delivery: OTP, quote email, invoice email, receipt.
5. Verify NCBA STK Push flow: subscription payment, invoice collection.

**Credential dependencies:** External — Resend account setup (Resend dashboard), NCBA merchant onboarding (bank process, timeline unknown).

**Testing requirements:**
- Send test quote email to a real email address; verify delivery.
- Initiate test STK Push to a test M-Pesa number; verify callback received.
- Server PDF renders correctly in production (memory and timeout within bounds).

**Acceptance criteria:**
- `GET /api/superadmin/operations` shows Resend as `connected`.
- A subscription payment via M-Pesa sets `Subscription.status = ACTIVE`.

---

### Phase 0.4a — Additive Multi-Organisation Migration

**⚠️ PO-1 decision (active org: User vs Session) required before this phase begins.**

**Business objective:** Add `OrganisationMembership` junction table and backfill existing data. Keep all existing columns and behaviour **completely unchanged**. This phase is fully reversible.

**What changes:**
1. Add `OrganisationMembership` table (new).
2. Backfill rows from `User.organisationId` and `User.teamRole` for every existing user with an org.
3. Add `User.activeOrganisationId` nullable column (initially null for all existing users; not yet used by `getOrganisationId()`).
4. Add `POST /api/auth/switch-org` and `GET /api/auth/memberships` endpoints.

**What does NOT change:**
- `getOrganisationId()` still reads `User.organisationId` (old column) — zero behaviour change.
- `requireTeamRole()` still reads `User.teamRole` — zero behaviour change.
- No call sites updated.

**Backfill tie-break:** Use `User.createdAt` for the owner membership `joinedAt` to avoid identical timestamps from a batch insert.

**Database changes:**
- New model: `OrganisationMembership` (junction table).
- Modified: `User` gains `activeOrganisationId String?` nullable column.

**Rollback:** Drop the `OrganisationMembership` table; remove `activeOrganisationId` column. The old schema is unchanged and still authoritative.

**Acceptance criteria:**
- All existing tests pass (zero regression).
- Every user with an `organisationId` has a corresponding `OrganisationMembership` row after backfill.
- `POST /api/auth/switch-org` updates `User.activeOrganisationId`.
- `GET /api/auth/memberships` returns the user's membership list.
- `getOrganisationId()` still returns the same org as before the migration for every user.

---

### Phase 0.4b — Authorisation Cutover and Invitation Acceptance

**⚠️ PO-11 decision (multi-owner rule and revised-proposal model) required before this phase begins.**

**Business objective:** Switch `getOrganisationId()` to use `OrganisationMembership`, convert all 18 `teamRole` call sites to membership lookups, and build the **currently missing** invitation acceptance flow from scratch.

**Current state:** `TeamInvitation.acceptedAt` is read in two places in `index.ts` (lines 6662, 6705) but written nowhere. There is no `POST /api/team/invitations/:id/accept`, no token-consumption route. Phase 0.4b must **build** invitation acceptance — not modify it.

**What changes:**
1. Rewrite `getOrganisationId()` to use three-tier resolution:
   - Tier 1: `User.activeOrganisationId`
   - Tier 2: `organisation.findFirst({ where: { ownerId: userId } })` — **preserved from current implementation**
   - Tier 3: `OrganisationMembership.findFirst({ where: { userId }, orderBy: [{ role: 'OWNER' first }, { joinedAt: 'asc' }, { id: 'asc' }] })`
2. Update `requireTeamRole()` to query `OrganisationMembership.role`.
3. Convert all 18 `teamRole` reference sites (see call-site inventory in API architecture document, §Org Migration Call-Site Inventory).
4. Build invitation acceptance: `GET /api/team/invitations/lookup?token=`, `POST /api/team/invitations/:id/accept`, invitee-facing frontend route.
5. Invitation acceptance creates an `OrganisationMembership` row for the invitee.
6. Deprecate `User.teamRole` column (retained but no longer written post-cutover).

**Mandatory regression test:** For every existing user, `getOrganisationId()` must return the same `organisationId` before and after this phase. This test must run before go-live.

**Acceptance criteria:**
- `grep -rn "\.teamRole" api/src/` returns zero results.
- All 27+ tenant isolation tests pass.
- Adversarial tests for the four inline guards (lines 5081, 5347, 5351, 5361) pass.
- Invitation acceptance happy path: token lookup → accept → `OrganisationMembership` row created.
- Resolution continuity: same org returned for all users pre- and post-cutover.

**Rollback:** Revert `getOrganisationId()` to query `User.organisationId`; revert `requireTeamRole()` to query `User.teamRole`. Both old columns retained for exactly this reason.

**Proposed `OrganisationMembership` model:**
```prisma
model OrganisationMembership {
  id             String       @id @default(cuid())
  userId         String
  user           User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  organisationId String
  organisation   Organisation @relation(fields: [organisationId], references: [id], onDelete: Cascade)
  role           TeamRole     @default(MEMBER)   // OWNER | ADMIN | MEMBER
  joinedAt       DateTime     @default(now())
  invitedBy      String?

  @@unique([userId, organisationId])
  @@index([userId, role])
  @@index([organisationId, role])
}
```

**Active organisation selection (working decision — PO-1):** `activeOrganisationId` lives on `User`. Switching org affects all sessions for that user. This is acceptable for Phase 0.4 (single-device usage is the norm). Session-scoped active org is a Phase 2 consideration.

**Ownership precedence (working decision — PO-11):**
- Multiple OWNER rows in `OrganisationMembership` are permitted; at least one OWNER must always exist (enforced at application level).
- During Phase 0.4b transition: `Organisation.ownerId` is kept as a read-only fallback.
- After Phase 0.4b: `OrganisationMembership.role = OWNER` is authoritative; `Organisation.ownerId` is deprecated.

---

## Phase 1 — Product Completion and AI Capabilities

**Business objective:** Complete the existing product to market-ready quality and add AI-assisted quote drafting.

**Estimated complexity:** L

**Completion definition:** AI quote drafting live; product metadata visible in frontend; all plan entitlements enforced; existing feature parity across all 16 industry packs.

---

### Phase 1.1 — Product Catalogue Frontend Completion

**Business objective:** Surface the 15 new `ServiceItem` fields (SKU, ISBN, publisher, gradeLevel, subcategory, etc.) that have been in the schema since migration `20261128000000` but are not yet displayed in the frontend.

**Functional requirements:**
1. Display `sku`, `barcode`, `isbn`, `publisher`, `gradeLevel`, `subcategory` in the catalogue item detail view.
2. Display `supplierName`, `supplierSku`, `costPrice` in a "Cost & Supplier" section (OWNER/ADMIN only).
3. Display `imageUrl` as a product image thumbnail.
4. Allow editing all new fields via the catalogue item form.
5. Show `stockQty` and `reorderLevel` as read-only indicators (write UI deferred to inventory management phase).

**Files to modify:** `web/src/QuoteWorkspace.tsx` (ServiceItem display/form sections).

**Testing:** Manual: create a bookshop item with ISBN/publisher/gradeLevel; verify display. Automated: no new API tests needed (API already stores/returns these fields).

---

### Phase 1.2 — AI Quote Drafting (Snap to Quote — Text Input)

**Business objective:** Allow a user to describe a quote in plain text and have AI generate a draft, using the existing `api/src/ai-quote.ts` validator.

**⚠️ PO-5 decision required:** Choose AI provider (Anthropic Claude recommended — the tool schema in `ai-quote.ts` is in the Anthropic Messages API format and would need conversion for OpenAI).

**Functional requirements:**
1. New endpoint `POST /api/quotes/ai-draft` accepts `{ text: string, customerId?: string }`.
2. Endpoint loads the caller's `ServiceItem` catalogue as the `ValidationContext.catalogue`.
3. Calls the Anthropic Messages API with `PROPOSE_QUOTE_TOOL` from `ai-quote.ts`.
4. Passes AI response through `validateProposal()` — never bypasses it.
5. Returns the validated draft to the frontend: `{ ok, customerName, lines, notes, assumptions, questions, warnings }`.
6. Input capped at `MAX_INPUT_CHARS = 2000` (defined in `ai-quote.ts`).
7. Stores the raw AI response alongside the validated result for debugging (append-only `AiDraftLog` table). **`AiDraftLog` rows are purged after 90 days.** `userText` may contain PII (customer names, pricing); treat under Kenya Data Protection Act 2019; do not expose in superadmin UIs without redaction.
8. Rate-limited: **100 AI drafts per workspace per month** (Growth); 500 per month (Team); unlimited for TRIALING workspaces. Use `quotaState()` and `startOfMonthEAT()` helpers — same pattern as `quotesPerMonth`. Add `aiDraft: boolean` and `aiDraftsPerMonth: number` to `PLAN_ENTITLEMENTS` in `plans.ts`; do not use a separate hardcoded limit map.
9. Requires Growth plan or higher (new entitlement: `aiDraft: boolean`).

**Existing functionality to reuse:** `PROPOSE_QUOTE_TOOL`, `validateProposal()`, `priceAppearsInText()`, `MAX_INPUT_CHARS`, `MAX_LINES` — all in `api/src/ai-quote.ts`. No changes to these functions.

**New entitlement required:** Add `aiDraft: boolean` and `aiDraftsPerMonth: number` to `Entitlements` in `plans.ts`. Values: `STARTER: { aiDraft: false, aiDraftsPerMonth: 0 }`, `GROWTH: { aiDraft: true, aiDraftsPerMonth: 100 }`, `TEAM: { aiDraft: true, aiDraftsPerMonth: 500 }`. Use `quotaState()` with `Subscription.aiDraftUsedThisMonth` — do not introduce a separate hardcoded limit map.

**Model identifier:** Configured via `ANTHROPIC_MODEL` environment variable. Do not hardcode a model name in any planning document or source file.

**Database changes:**
- New model `AiDraftLog` (append-only):
  ```prisma
  model AiDraftLog {
    id             String   @id @default(cuid())
    organisationId String
    userId         String
    userText       String   @db.Text
    rawResponse    Json
    validatedOk    Boolean
    tokensUsed     Int?
    createdAt      DateTime @default(now())
    @@index([organisationId, createdAt])
  }
  ```

**API changes:**
- New: `POST /api/quotes/ai-draft` — `requireAuth`, Growth+ gate.
- New env variable: `ANTHROPIC_API_KEY` (add to `.env.prod.example`).

**Frontend changes:**
- New "Describe your quote" button in QuoteWorkspace quote editor.
- AI draft input modal: textarea (2000 char limit), submit button, loading state.
- Draft review screen: show extracted lines, `needsPrice` indicators, `assumptions`, `questions`, `warnings`.
- "Create quote from draft" action: populates the standard quote editor.

**Testing requirements:**
- `api/tests/ai-quote.test.ts` already tests `validateProposal()` — no changes needed there.
- New test: `POST /api/quotes/ai-draft` with mocked Anthropic response; verify validation runs.
- New test: price hallucination scenario — AI returns invented price; verify `needsPrice = true`.
- New test: Starter plan user gets 403.

**Acceptance criteria:**
- Given a text input "Quote for Mwangi: 2 reams of A4 paper at 500 each", AI returns a draft with correct line.
- Given a price the AI invented (not in catalogue or text), `needsPrice = true` and `unitPrice = 0`.
- Starter user: 403 with upgrade prompt.

---

### Phase 1.3 — Snap to Quote — Document Input (PDF, Image, Excel)

**Business objective:** Allow users to upload a document (shopping list, printed RFQ, Excel spreadsheet) and extract quote lines automatically.

**⚠️ PO-6 decision required:** OCR provider. Recommendation: **AWS Textract** for Kenya (handles handwritten Arabic/English mixed documents better than alternatives; pricing ~$1.50/1000 pages; straightforward S3 integration). Fallback: Google Cloud Vision API (similar pricing, superior handwriting). Azure Form Recognizer: best for structured forms but overkill for this use case.

**Functional requirements:**
1. New endpoint `POST /api/quotes/document-draft` — multipart upload.
2. Supported file types: JPEG, PNG, WEBP (images), PDF (single/multi-page), XLSX/XLS (spreadsheets).
3. File size limit: 10MB.
4. For images and PDFs: send to OCR service; extract raw text.
5. For Excel: use `xlsx` library to extract row data as structured text.
6. Pass extracted text to the same `POST /api/quotes/ai-draft` logic (reuse Phase 1.2 pipeline).
7. Confidence scoring: low-confidence OCR words flagged for human review.
8. If OCR fails or returns < 20 words: return 422 with `{ message: "Could not extract text from document" }`.
9. Store uploaded file temporarily (24-hour TTL, then delete). Do not permanently store source documents.
10. Human review UI: show extracted text before AI processing; allow editing; then submit for AI quote draft.

**Files to create/modify:**
- New: `api/src/ocr-service.ts` — OCR provider abstraction (interface + AWS Textract implementation).
- New: `api/src/document-intake.ts` — file type detection, routing (image → OCR, Excel → xlsx parser).
- Modified: `api/src/index.ts` — new `POST /api/quotes/document-draft` endpoint.
- New: `api/tests/document-intake.test.ts` — unit tests for extraction logic.
- Modified: `web/src/QuoteWorkspace.tsx` — document upload UI, extracted text review.

**External dependencies:** AWS Textract (`@aws-sdk/client-textract`), `xlsx` library for Excel parsing.

**Cost management:** Cap at 50 document uploads per workspace per month. Store usage counter in `Subscription` or a new `UsageCounter` model. Alert on OCR cost spikes.

**Testing requirements:**
- Test with a JPEG photo of a handwritten Kenyan shopping list.
- Test with a printed PDF RFQ.
- Test with an Excel spreadsheet with item/qty/price columns.
- Verify OCR errors produce human-readable messages, not raw API errors.

---

### Phase 1.4 — Supplier Contact Management (Complete the Existing `Supplier` Model)

**Business objective:** Complete the `Supplier` model that was added in migration `20261128000000` but has no API endpoints or UI. This is the tenant-scoped supplier contact book (a business's own suppliers — NOT the marketplace cross-tenant concept).

**⚠️ PO-2 CONTRADICTION FLAGGED:** The existing `Supplier` model is a tenant-scoped contact record (like a customer but for suppliers). The marketplace requires a cross-tenant `MarketplaceProfile` concept. These are fundamentally different things. **Decision required: should the existing `Supplier` model be renamed `SupplierContact` to avoid confusion with the marketplace `MarketplaceOrg` concept?** This plan recommends: yes, clarify naming now before marketplace is built.

**Functional requirements:**
1. `GET /api/suppliers` — list org's supplier contacts (paginated, search).
2. `POST /api/suppliers` — create supplier contact.
3. `PUT /api/suppliers/:id` — update.
4. `DELETE /api/suppliers/:id` — delete (guard FK if used by ServiceItems).
5. `POST /api/suppliers/:id/archive` — soft delete (add `archivedAt` field).
6. Frontend: add "Suppliers" panel to workspace navigation (Growth plan feature).
7. Link supplier contacts to ServiceItems: `ServiceItem.supplierName` is currently free text; optionally link to `Supplier.id`.

**Database changes (additive):**
- Add `archivedAt DateTime?` to `Supplier` model.
- Add optional `supplierId String?` FK to `ServiceItem` → `Supplier`.

**API changes:** 5 new endpoints under `/api/suppliers`.

**Migration:** Additive (nullable columns). Safe rollback.

---

### Phase 1.5 — Admin-Configurable Industry Packs

**Business objective:** Move industry pack definitions from TypeScript code (`api/src/industry-packs.ts`) into the database so new verticals can be added without a redeploy.

**Functional requirements:**
1. New `IndustryPack` model: `id, slug, name, matchKeywords Json, active, sortOrder`.
2. New `IndustryPackItem` model: `id, packId, name, category, subcategory, kind, unit, defaultPrice, description, ...all ServiceItem fields`.
3. New `IndustryPackTemplate` model: mirroring `QuoteTemplate` structure.
4. Superadmin endpoints: CRUD for packs, items, templates.
5. `ensureIndustryDefaults()` reads from DB instead of hardcoded TypeScript.
6. Idempotent seed command: convert all 16 existing packs from `industry-packs.ts` into DB rows
   without overwriting existing admin edits.
7. Hardcoded business type dropdowns in `MarketingSite.tsx` and `QuoteWorkspace.tsx` replaced with `GET /api/public/industry-types` endpoint reading from DB.

**Files to modify:** `api/src/industry-packs.ts` (becomes a DB reader), `api/src/index.ts` (new endpoints), `web/src/MarketingSite.tsx`, `web/src/QuoteWorkspace.tsx`.

**Migration:** Additive new tables. Run `npm run seed:industry-packs` after migration to seed the
legacy 16 packs; production deployment must run this idempotent seed step.

---

### Phase 1.6 — Deferred into Phase 5

The five missing vertical packs originally scoped here are consolidated into Phase 5 to avoid
duplicating the same work in two phases. Phase 1.5 provides the database-backed pack infrastructure;
Phase 5 adds and validates the pack data. Phase 1.6 is not a separate implementation gate.

---

## Phase 2 — Marketplace (iQuote Market)

**⚠️ HARD PREREQUISITE: Stage 12 demand validation must produce a written GO decision stored in `docs/marketplace/DECISION_RECORD.md` before ANY Phase 2 work begins. The validation framework is in `docs/marketplace/STAGE12_VALIDATION.md`.**

**Business objective:** Build the multi-supplier RFQ marketplace that allows buyers to discover suppliers, request quotations from multiple providers simultaneously, compare proposals, award contracts, and issue purchase orders.

**Estimated complexity:** XL

**Completion definition:** A buyer can post an RFQ, suppliers can respond with proposals, buyer compares and awards, PO generated.

---

### Phase 2.1 — Marketplace Profile Registration

**Business objective:** Allow organisations to register as buyers, suppliers, or both in the marketplace.

**User stories:**
- As a buyer, I want to create a buyer profile so I can post RFQs and receive proposals.
- As a supplier, I want to register my business as a provider with service categories and coverage areas.
- As a superadmin, I want to verify supplier profiles before they can receive invitations.

**Functional requirements:**
1. Any `Organisation` can create a `MarketplaceProfile` (from `docs/marketplace/STAGE13_SCHEMA_DESIGN.md`).
2. Profile types: `BUYER`, `SUPPLIER`, `BOTH`.
3. Supplier profiles start `UNVERIFIED`; superadmin must approve to `VERIFIED` before receiving invitations.
4. Buyer profiles are self-service (no verification required to post RFQs).
5. `serviceCategories` and `coverageAreas` stored as JSON arrays.
6. `pilotCohort` flag: initially only pilot-approved orgs can access marketplace features.

**Database changes:** Add `MarketplaceProfile` model (from Stage 13 design doc). Migration is additive.

**API changes:**
- `GET /api/marketplace/profile` — view own profile.
- `PUT /api/marketplace/profile` — update categories/areas/capacity.
- `POST /api/marketplace/profile` — create profile (sets `UNVERIFIED` for SUPPLIER).
- `POST /api/superadmin/marketplace/profiles/:id/verify` — verify supplier.
- `POST /api/superadmin/marketplace/profiles/:id/reject` — reject supplier.

**Frontend changes:**
- New "Market" section in workspace navigation.
- Supplier registration form: service categories (multi-select), coverage areas, capacity.
- Verification status indicator.

---

### Phase 2.2 — RFQ Creation and Management

**Business objective:** Allow buyers to post Requests for Quotation, manually or from a Snap to Quote extraction.

**User stories:**
- As a buyer, I want to describe what I need and post an RFQ so suppliers can respond.
- As a buyer, I want to upload a shopping list document and have it converted to an RFQ.
- As a buyer, I want to set a submission deadline and optionally disclose my budget.

**Functional requirements:**
1. RFQ creation from scratch: scope, category, location, timing, budget (optional and optional visibility), deadline.
2. RFQ creation from Snap to Quote output: pre-populate RFQ line items from AI-extracted list.
3. RFQ statuses: `DRAFT → OPEN → CLOSED → AWARDED → EXPIRED` (from Stage 13 design).
4. Buyer can close RFQ manually before deadline.
5. System expires RFQs 48 hours after deadline with no award.
6. Buyer can attach files (photos, specs) to RFQ.
7. `buyerCustomerId` optional link to `Customer` model (for B2B buyer-to-their-customer workflows).

**Database changes:** Add `RFQ` model and `RFQStatus` enum (from Stage 13 design doc).

**API changes:**
- `POST /api/marketplace/rfqs` — create RFQ (DRAFT).
- `POST /api/marketplace/rfqs/:id/publish` — publish RFQ and trigger invitation discovery.
- `GET /api/marketplace/rfqs` — list own RFQs.
- `GET /api/marketplace/rfqs/:id` — view RFQ with invitations and proposal summary (counts, not details).
- `POST /api/marketplace/rfqs/:id/close` — close early.

---

### Phase 2.3 — Supplier Discovery and Invitations

**Business objective:** Match RFQs to eligible verified suppliers using the eligibility algorithm from Stage 13 design; send invitations.

**Matching algorithm (from `docs/marketplace/STAGE13_SCHEMA_DESIGN.md` §9):**
1. Filter: `role IN (SUPPLIER, BOTH)`, `verificationStatus = VERIFIED`, `active = true`, `pilotCohort = true`.
2. Filter: `serviceCategories` contains `RFQ.category`.
3. Filter: `coverageAreas` contains `RFQ.location`.
4. Filter: `capacityPerMonth` > active job count (if set).
5. Rank by: response history, selection history, verification recency.
6. Buyer reviews matched list and manually confirms which suppliers to invite.
7. No automatic invitation without buyer confirmation.

**Privacy enforcement:** Suppliers cannot see other invitations. See Stage 13 design §4 for Prisma `where` patterns.

**Database changes:** Add `RFQInvitation` model and `InvitationStatus` enum (from Stage 13 design).

**API changes:**
- `GET /api/marketplace/rfqs/:id/matches` — returns matched supplier list for buyer review.
- `POST /api/marketplace/rfqs/:id/invite` — buyer confirms invitations (body: `{ supplierIds: string[] }`).
- `GET /api/marketplace/invitations` — supplier's invitation inbox.
- `GET /api/marketplace/invitations/:id` — invitation detail (includes RFQ scope but not other invitees).
- `POST /api/marketplace/invitations/:id/accept` — accept invitation.
- `POST /api/marketplace/invitations/:id/decline` — decline invitation.

**Fairness checks:** Log invitation distribution per supplier. Flag in superadmin if any supplier receives > 60% of invitations in a 30-day window.

---

### Phase 2.4 — Supplier Proposals

**Business objective:** Allow accepted suppliers to submit proposals with line items, pricing, and timeline.

**User stories:**
- As a supplier, I want to submit a proposal for an RFQ I was invited to, with my own pricing.
- As a supplier, I want to withdraw my proposal before the deadline if I can no longer fulfill the work.
- As a buyer, I want to see all proposals received for my RFQ, with pricing and timeline.

**Functional requirements:**
1. Supplier can only submit a proposal if `RFQInvitation.status = ACCEPTED`.
2. Proposal has `lineItems` (JSON), `terms`, `timeline`, `total`, `taxTotal`, `subtotal`, `currency`.
3. Proposal totals computed server-side from `lineItems` using `roundMoney()`.
4. Supplier can withdraw before RFQ deadline (proposal sets `WITHDRAWN`; buyer does not see it).
5. Buyer sees proposals from all participating suppliers simultaneously (no sequential reveal).
6. Buyer cannot see `WITHDRAWN` proposals.

**Privacy enforcement (from Stage 13 design §4):**
- Supplier query: `where: { providerOrganisationId: req.organisationId }`.
- Buyer query: `where: { rfq: { buyerOrganisationId: req.organisationId } }`.
- Suppliers never see other suppliers' proposals.

**Database changes:** Add `MarketplaceProposal` model and `ProposalStatus` enum (from Stage 13 design).

**API changes:**
- `POST /api/marketplace/proposals` — submit proposal (requires accepted invitation).
- `GET /api/marketplace/proposals` — supplier's own proposals.
- `POST /api/marketplace/proposals/:id/withdraw` — withdraw proposal.
- `GET /api/marketplace/rfqs/:id/proposals` — buyer views proposals for own RFQ.

---

### Phase 2.5 — Proposal Comparison and Award

**Business objective:** Give buyers a side-by-side comparison view and allow awarding to one or multiple suppliers.

**User stories:**
- As a buyer, I want to compare proposals side-by-side on price, timeline, and terms.
- As a buyer with a large order, I want to split the award across two suppliers (partial award).
- As a buyer, I want to convert the winning proposal into a Quote I can send to my customer.

**Functional requirements:**
1. Comparison view: proposals sorted by total price (default), with timeline and term annotations.
2. Single award: select one proposal → `SELECTED`; all others → `DECLINED`; `RFQ.status = AWARDED`.
3. **Partial awards (edge case):** Split RFQ line items across multiple proposals. Requires `RFQAward` model mapping line items to proposals. See separate design note below.
4. Proposal-to-Quote conversion: on award, create a `Quote` in buyer's org from proposal line items. `Quote.status = DRAFT`. Buyer reviews before sending to their customer.
5. Notify winning supplier: `proposal.status = SELECTED` visible to supplier.
6. Notify losing suppliers: `proposal.status = DECLINED` visible to them.
7. All other proposals for this RFQ are automatically declined.

**Partial Award Design Note:** A partial award requires:
- New `RFQAward` model: `{ id, rfqId, proposalId, lineItemIndices Json, awardedTotal Decimal }`.
- Multiple `SELECTED` proposals on one RFQ (change constraint from one-per-RFQ to allow multiple).
- Multiple `Quote` rows created (one per supplier for their awarded items).
- This is a Phase 2.5 extension — simple single-award is built first.

**⚠️ CONTRADICTION FLAGGED:** The Stage 13 design has `MarketplaceProposal.invitationId @unique` — this implies one proposal per invitation. Partial awards require multiple proposals per invitation or multiple invitations to the same supplier. Resolution: for partial awards, the buyer creates a second invitation round. Flag this to product owner.

**Database changes:** `MarketplaceAudit` model (from Stage 13 design). `RFQAward` for partial awards (new, not in Stage 13 design).

**API changes:**
- `POST /api/marketplace/rfqs/:id/proposals/:proposalId/select` — single award.
- `POST /api/marketplace/rfqs/:id/award` — partial award (body: `{ awards: [{proposalId, lineItemIndices}] }`).
- Quote conversion happens server-side within the select/award handler.

---

### Phase 2.6 — Purchase Orders

**Business objective:** Generate formal purchase orders after supplier award, confirming what will be supplied, at what price, and when.

**Functional requirements:**
1. PO created from awarded `MarketplaceProposal` or from a manually created award.
2. PO fields: `poNumber` (sequential, like quote numbering), `supplierId`, `buyerOrgId`, `lineItems`, `deliveryAddress`, `paymentTerms`, `deliveryDate`, `total`, `status`.
3. PO statuses: `DRAFT → ISSUED → ACKNOWLEDGED → FULFILLED → CANCELLED`.
4. Supplier acknowledges PO receipt.
5. PO PDF generated (server-side PDF pipeline from Phase 0.3).
6. PO emailed to supplier on issue.

**Database changes:**
```prisma
model PurchaseOrder {
  id              String   @id @default(cuid())
  organisationId  String   // buyer org
  poNumber        String
  rfqId           String?
  rfq             RFQ?     @relation(...)
  proposalId      String?
  supplierId      String   // MarketplaceProfile.id
  deliveryAddress String?
  paymentTerms    String?
  deliveryDate    DateTime?
  lineItems       Json
  subtotal        Decimal  @db.Decimal(14, 2)
  taxTotal        Decimal  @db.Decimal(14, 2)
  total           Decimal  @db.Decimal(14, 2)
  currency        String   @default("KES")
  status          String   @default("DRAFT")
  issuedAt        DateTime?
  acknowledgedAt  DateTime?
  fulfilledAt     DateTime?
  cancelledAt     DateTime?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  @@unique([organisationId, poNumber])
  @@index([organisationId, status])
}
```

---

### Phase 2.7 — Supplier Fulfilment and Delivery Confirmation

**Business objective:** Allow suppliers to update delivery status and buyers to confirm receipt.

**Functional requirements:**
1. Supplier accepts an issued PO: `ISSUED` → `ACCEPTED`, then marks it fulfilled: `ACCEPTED` → `FULFILLED`.
2. Suppliers record dispatches, tracking references, notes, and private PDF/image delivery evidence.
3. Buyer confirms full or partial receipt. Full receipt moves `FULFILLED` → `ACKNOWLEDGED` and records `receivedAt`; partial receipt leaves the PO open for another delivery.
4. Full receipt creates a supplier-owned draft invoice linked to the PO. The supplier reviews and issues it; partial receipt does not create an invoice.
5. iQuote does not own or manage the physical delivery — this tracks status only.

**Non-functional:** iQuote explicitly does not hold supplier funds. No escrow. Payment terms are between buyer and supplier.

---

### Phase 2.8 — Disputes

**Functional requirements:**
1. Either PO participant can raise a dispute (delivery not received, incorrect items, partial delivery, or other).
2. Disputes include a description, a participant-only message thread, and private PDF/image evidence.
3. Status transitions are `OPEN → UNDER_REVIEW|ESCALATED`, `UNDER_REVIEW → ESCALATED|RESOLVED`, and `ESCALATED → UNDER_REVIEW|RESOLVED`; `RESOLVED` is terminal.
4. iQuote facilitates dispute communication; it does not arbitrate financial outcomes or hold funds.
5. Superadmins can review, escalate, resolve, and message on disputes; administrative status changes are audited.

---

### Phase 2.9 — Marketplace Audit Trail

**Business objective:** Maintain a complete audit trail of all marketplace actions for compliance, support, and anti-fraud purposes.

**Database changes:** `MarketplaceAudit` model from Stage 13 design.

**All audit events:** RFQ_CREATED, RFQ_PUBLISHED, RFQ_CLOSED, RFQ_EXPIRED, RFQ_AWARDED, INVITATION_SENT, INVITATION_ACCEPTED, INVITATION_DECLINED, INVITATION_EXPIRED, PROPOSAL_SUBMITTED, PROPOSAL_WITHDRAWN, PROPOSAL_SELECTED, PROPOSAL_DECLINED, PROPOSAL_CONVERTED_TO_QUOTE, PROFILE_VERIFIED, PROFILE_REJECTED, PO_ISSUED, PO_ACKNOWLEDGED, PO_FULFILLED, DISPUTE_RAISED, DISPUTE_RESOLVED.

---

## Phase 3 — Commercial Architecture and Monetisation

**Business objective:** Build the commercial layer for marketplace monetisation while keeping iQuote's subscription business intact.

**⚠️ PO-7 decision required:** Transaction fee model vs. pure subscription.

**Estimated complexity:** L

---

### Phase 3.1 — Subscription Plan Updates for Marketplace

**New entitlements required for marketplace access:**

| Feature | Starter | Growth | Team | Marketplace Supplier | Institutional |
|---|---|---|---|---|---|
| Marketplace buyer (post RFQs) | No | Yes | Yes | Yes | Yes |
| Marketplace supplier (receive invitations) | No | No | No | Paid separately | Yes |
| Verified supplier badge | No | No | No | Included | Included |
| AI quote drafting | No | Yes | Yes | Yes | Yes |
| Snap to Quote (document upload) | No | Yes | Yes | Yes | Yes |
| Priority supplier listing | No | No | No | Paid add-on | — |

**New subscription products:**
1. **iQuote Business plans** (existing): Starter KES 800, Growth KES 1,500, Team KES 4,500/month.
2. **iQuote Supplier plan**: KES 2,500/month. Includes: marketplace supplier profile, invitation inbox, proposal submission, verified badge.
3. **Priority listing add-on**: KES 500/month. Increases matching rank.
4. **Lead quota model** (alternative to subscription): KES 300/qualified invitation received. No monthly fee.

**⚠️ iQuote does NOT hold supplier funds.** Transaction fees over marketplace transactions would require a payment gateway licence. All transaction fees collected must be: (a) subscription or platform fees paid directly to iQuote, not through supplier payment flows, OR (b) a separate invoicing arrangement. Flag to product owner.

---

### Phase 3.2 — Qualified Lead and Premium Listing

**Functional requirements:**
1. `PremiumListing` model: supplier pays for elevated ranking in buyer-facing supplier discovery.
2. Premium listings expire monthly; renew via M-Pesa STK Push.
3. Superadmin can configure premium listing prices by category.
4. `MarketplaceProfile.premiumUntil DateTime?` — drives ranking.

---

### Phase 3.3 — Payment Separation

**Functional requirements:**
1. iQuote subscription payments: M-Pesa STK to iQuote's own NCBA account (existing `BillingPayment` flow).
2. Supplier-to-buyer transactions: **not processed by iQuote**. Buyer pays supplier directly (bank transfer, M-Pesa, cash). iQuote records payment confirmation but does not handle the funds.
3. `PurchaseOrder.paymentTerms` and `PurchaseOrder.paymentMethod` are informational only.
4. `PaymentConfirmation` model: buyer records confirmation of payment to supplier (reference number, date, amount). iQuote does not validate.

**Non-functional:** This design is intentional to avoid requiring a Payment Service Provider licence in Kenya.

---

## Phase 4 — Institutional Procurement (iQuote Procurement)

**Business objective:** Support institutional buyers (NGOs, schools, hospitals, government agencies) with multi-level approval workflows, budget management, and formal procurement compliance.

**⚠️ PO-8 decision required.** Recommend deferring until Phase 2 (marketplace) is live and validated.

**Estimated complexity:** XL

---

### Phase 4.1 — Institutional Buyer Profile

**Functional requirements:**
1. Organisation type: `INSTITUTIONAL` (extends existing `Organisation`).
2. `BudgetCode` model: budget codes from chart of accounts, with approved amounts per budget period.
3. Procurement officers, finance controllers, department heads as team roles.
4. `InstitutionProfile`: legal name, registration number, procurement policy document.

---

### Phase 4.2 — Requisition and Approval Workflow

**Functional requirements:**
1. `Requisition` model: request by any team member for a purchase.
2. Fields: items requested (from catalogue or free text), estimated cost, budget code, justification.
3. Approval chain: configurable per organisation (1 level, 2 levels, or N levels).
4. `RequisitionApproval` model: each approver's decision (APPROVED / REJECTED / RETURNED).
5. Delegation of authority: approval limits per role (e.g., Manager up to KES 50,000; Director unlimited).
6. Approved requisition auto-generates an RFQ in iQuote Market.

---

### Phase 4.3 — Budget Management

**Functional requirements:**
1. Budget codes linked to approved annual/quarterly amounts.
2. Committed vs. actual spend tracking.
3. Budget exceeded warning before requisition submission.
4. Budget utilisation report (superadmin + finance controller).

---

### Phase 4.4 — Compliance and Reporting

**Functional requirements:**
1. Procurement reports: spend by supplier, spend by budget code, approval turnaround time.
2. Audit trail: every approval decision, budget commit, PO issue.
3. Export: CSV/Excel procurement reports.
4. eTIMS integration (Kenya electronic tax invoicing) — deferred pending Kenya Revenue Authority readiness assessment.

---

## Phase 5 — Industry Expansion and Vertical Specialisation

**Business objective:** Expand to additional industries where the product direction already applies
technically. This phase absorbs the former Phase 1.6 missing-pack scope. Marketing rollout is phased;
technical support is added ahead of marketing.

**Estimated complexity:** M per vertical

**Verticals to add (in order of market size):**
1. Agriculture / Agrovets — fertilisers, seeds, pesticides, veterinary products.
2. Office / Institutional supplies — stationery, furniture, IT equipment.
3. Medical / Laboratory equipment — lab reagents, diagnostic equipment.
4. Industrial / Manufacturing — raw materials, industrial tools, MRO.
5. Education / TVET — training materials, lab equipment, uniforms.
6. Professional services — legal, accounting, consulting (SOW-based quoting).

**Acceptance criteria per vertical:**
- Add an active, database-backed industry pack with 10–20 useful starter items, match keywords,
  and at least one quote template; leave prices unset/zero unless they are validated with users.
- Verify the pack appears in public industry types, resolves during workspace setup, and its starter
  items/templates are available in the catalogue.
- Add a document template or schema fields only where an evidenced workflow requires them; prefer
  the existing `ServiceItem` metadata.

**Implementation status:** All six verticals are now represented by migration
`20261204000000_phase5_vertical_packs`; each has ten unpriced starter items, match keywords, and
two quote templates. Local migration, public-listing, and workspace-resolution checks pass. The
production rollout remains blocked by the Phase 0.1 release gate below.

**Release gate:** Phase 5 is the final numbered feature phase in this master plan, not a production
readiness sign-off. Production migrations remain blocked on completing the Phase 0.1 production
schema-drift, backup, and restore-baseline work. Deployment and operational readiness must be
verified separately before launch.

---

## Cross-Cutting Concerns

### Security
- All marketplace queries enforce org-scoped privacy at the Prisma `where` clause level (not just UI).
- Supplier proposals are never exposed to competing suppliers.
- `MarketplaceAudit` is append-only; no update/delete endpoints.
- File uploads (document intake): magic bytes validated; temporary storage with 24-hour TTL.
- AI prompt injection: `userText` is passed as user message content, not as a system prompt; `validateProposal()` sanitises all AI output before it touches the database.
- PO documents: authenticated access only; signed URLs if moving to object storage.

### Performance
- `GET /api/reports` pagination required (currently unbounded `findMany`).
- Marketplace matching query must use the indexed fields: `(role, active, verificationStatus)` and `(serviceCategories)` — the latter is a JSON column; use a GIN index on PostgreSQL.
- Add `@@index` for JSON columns in marketplace models.

### Notifications
- Extend `Notification` model to support marketplace events: `INVITATION_RECEIVED`, `PROPOSAL_RECEIVED`, `PROPOSAL_SELECTED`, `PO_ISSUED`, `PO_FULFILLED`, `DISPUTE_RAISED`.
- Add `notificationType` discriminator to allow filtering by context.

### Internationalisation
- Multi-currency marketplace: all totals stored with explicit `currency` field (already the pattern).
- RFQ and proposal currencies must match or the comparison view normalises to buyer's currency.
- KES remains default; extend to USD, EUR, TZS, UGX for regional expansion.

