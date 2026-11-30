# iQuote 2.0 — Execution Roadmap

> **Status:** Execution roadmap. Phase 5 vertical-pack data is implemented and verified locally; production rollout remains gated on Phase 0.1.
> **Source:** All audit reports, master plan, database design, API architecture, and independent architecture review (29 November 2026).
> **Last revised:** December 2026 — reconciled against review findings C8, M4, M5, m1, m4, PO-10.

---

## Phase Dependency Diagram

```mermaid
flowchart TD
    P01[Phase 0.1\nDB Recovery + Drift Baseline\n7 explicit deliverables] --> P02[Phase 0.2\nEntitlement Enforcement\nPO-3a approval required]
    P01 --> P03[Phase 0.3\nCredentials + Feature Flags]
    P01 --> P04a[Phase 0.4a\nAdditive Org Membership\nAdd table, backfill, keep old columns]
    P04a --> P04b[Phase 0.4b\nAuth Cutover + Invitation Acceptance\nSwitch getOrganisationId, update 18 call sites,\nbuild invite acceptance — PO-1 and PO-11 required]

    P02 --> P11[Phase 1.1\nProduct Catalogue UI]
    P03 --> P12[Phase 1.2\nAI Text Draft\nPO-5 required]
    P04b --> P13a[Phase 1.3a\nSnap to Quote — PDF + XLSX\nDeterministic, no OCR]
    P13a --> P13b[Phase 1.3b\nSnap to Quote — Image OCR\nPO-6 required after spike]
    P02 --> P14[Phase 1.4\nSupplier Contacts]
    P14 --> P15[Phase 1.5\nAdmin-Config Industry Packs]
    P15 --> P51[Phase 5\nIndustry Pack Data + Vertical Expansion]

    P04b --> GATE_PO4{PO-4 Gate\nDECISION_RECORD.md\nsigned GO or NARROW}

    GATE_PO4 -->|GO| P21[Phase 2.1\nMarketplace Profile]
    GATE_PO4 -->|NARROW| NARROW[Re-scope Phase 2\nRe-estimate before scheduling]
    GATE_PO4 -->|STOP| STOP[Phases 2–5 cancelled\nPhase 1 is final scope]

    NARROW --> P21
    P21 --> P22[Phase 2.2\nRFQ Creation]
    P22 --> P23[Phase 2.3\nSupplier Discovery + Invitations]
    P23 --> P24[Phase 2.4\nProposals — PO-11 required]
    P24 --> P25[Phase 2.5\nComparison + Award]
    P25 --> P26[Phase 2.6\nPurchase Orders]
    P26 --> P27[Phase 2.7\nFulfilment]
    P27 --> P28[Phase 2.8\nDisputes]
    P25 --> P29[Phase 2.9\nAudit Trail]

    P26 --> PRICING[Separate Pricing +\nEntitlement Architecture\nRequired before Phase 3 estimation]
    PRICING --> P31[Phase 3.1\nSubscription Updates]
    P31 --> P32[Phase 3.2\nPremium Listings]
    P31 --> P33[Phase 3.3\nPayment Separation]

    P26 --> PHASE4_GATE{Phase 4 Validation Gate\nStage 12-equivalent required}
    PHASE4_GATE --> P41[Phase 4.1\nInstitutional Profile]
    P41 --> P42[Phase 4.2\nRequisition + Approval]
    P42 --> P43[Phase 4.3\nBudget Management]
    P43 --> P44[Phase 4.4\nCompliance Reports]

    STAGE12[Stage 12 Demand Validation\nParallel product activity\nNot engineering work] --> GATE_PO4
```

---

## Parallel vs Sequential Work

### Can run in parallel (no shared dependencies)
- Phase 0.2 (plan enforcement) and Phase 0.3 (credentials) can run simultaneously after Phase 0.1.
- Phase 1.1 (catalogue UI) and Phase 1.2 (AI text draft) can run simultaneously.
- Phase 1.3a (PDF/XLSX) and Phase 1.4 (supplier contacts) can run simultaneously.
- Stage 12 demand validation is a **product activity**, not engineering. Runs in parallel with Phases 0 and 1.
- Phase 5 (industry expansion) is data work; runs in parallel with Phase 2 after Phase 1.5 completes.

### Must be sequential
- Phase 0.1 → everything (schema must be stable first).
- Phase 0.4a → Phase 0.4b (additive migration must precede cutover).
- Phase 0.4b → Phase 2 (multi-org needed for marketplace).
- Phase 0.4b → Phase 1.3a (document intake depends on stable auth).
- Stage 12 GO decision → Phase 2.1 (hard gate — no calendar bypass).
- Phase 2.3 → 2.4 → 2.5 (invitation → proposal → award are hard dependencies).
- Phase 2.6 → 2.7 → 2.8 (PO lifecycle is sequential).
- Separate pricing/entitlement architecture → Phase 3.1 (Phase 3 cannot be estimated without it).

---

## Phase 0.1 — Database Recovery, Drift Analysis, and Baseline Preparation

**Business objective:** Establish a known-good production schema floor before any further changes. `prisma migrate deploy` currently fails on production (noted in `MEMORY.md`). This phase resolves that before any Phase 0.4 schema work is scheduled.

**Dependencies:** None — this is prerequisite to everything.

**Seven explicit numbered deliverables (all must be checked before Phase 0.4 begins):**

- [ ] **0.1.1** Run `prisma migrate status` against production; produce a written schema-diff report (`prisma migrate diff --from-url $PROD --to-schema-datamodel schema.prisma --script`), reviewed line by line. Store the report in `.agents/tasks/stage-reports/phase-0.1-drift-report.md`.
- [ ] **0.1.2** Take a `pg_dump` backup of production. Store in a location separate from the application server. Retain for a minimum of 30 days.
- [ ] **0.1.3** Restore the `pg_dump` into a **separate scratch database** (not production). Verify row counts match production across all tables. Document the row-count verification in `.agents/tasks/stage-reports/phase-0.1-restore-verification.md`.
- [ ] **0.1.4** Run all existing tests (`cd api && npx vitest run`) against the scratch database. All 15+ test files must pass. Document the result.
- [ ] **0.1.5** Document the Prisma baseline-and-resolve procedure in `MEMORY.md`: baseline the existing schema as a single `00000000000000_baseline` migration marked applied (`prisma migrate resolve --applied`), then move forward with real migrations.
- [ ] **0.1.6** Add a CI check to `.github/workflows/ci.yml` that runs `prisma migrate status` and fails if any migrations are reported as unapplied or pending.
- [ ] **0.1.7** Document the permanent prohibition of `prisma db push` against production in `MEMORY.md`. All future schema changes must use `prisma migrate dev` (local) and `prisma migrate deploy` (production).

**Acceptance criteria:**
- 0.1.1: Written drift report exists. If drift found, baseline migration created and applied.
- 0.1.2: `pg_dump` file exists and its file size is nonzero.
- 0.1.3: Row counts on scratch database match production within ±0 rows.
- 0.1.4: `npx vitest run` exits with code 0 against scratch database.
- 0.1.5: `MEMORY.md` contains the baseline-and-resolve procedure.
- 0.1.6: CI workflow updated; a drift would cause the job to fail.
- 0.1.7: `MEMORY.md` contains the `db push` prohibition note.

**Migration impact:** Potentially creating a baseline "squash" migration. No data loss.

**Rollback:** `pg_dump` from deliverable 0.1.2; restore from backup if anything goes wrong.

**⚠️ No Phase 0.4 work may be scheduled until all 7 deliverables are checked.**

---

## Phase 0.2 — Plan Entitlement Enforcement

**Business objective:** Close the commercial inconsistency where Starter users receive Growth features (Jobs, Reports, M-Pesa customer collection) for free. Currently zero routes enforce these plan keys despite `plans.ts` declaring `STARTER.jobs = false`.

**⚠️ PO-3a decision required before go-live (enforcement timing, affected-customer count).**

**Pre-Phase data query (run before this phase is approved):**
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

**Functional requirements:**
1. Add `PLAN_ENFORCEMENT_ENABLED` environment variable. Default `false` in existing deployments; `true` in new deployments. All enforcement gates check this flag before rejecting.
2. Gate `GET /api/jobs` and `POST /api/jobs` on `featureAllowed(ent, 'jobs')`.
3. Gate `GET /api/reports` on `featureAllowed(ent, 'reports')`.
4. Gate `POST /api/invoices/:id/mpesa/stk` on `featureAllowed(ent, 'customerMpesa')`.
5. Gate team invitations beyond plan limit on `teamMembers` entitlement (PO-3b, deferred — depends on Phase 0.4b invitation acceptance).
6. Return 403 with `PLAN_FEATURE_CODE` and `featureUnavailableMessage()` for all gates.
7. Confirm `web/src/api.ts` propagates `error.code` from response body to callers. Add upgrade prompts in `QuoteWorkspace.tsx` for `PLAN_FEATURE_UNAVAILABLE` on jobs/reports/M-Pesa.
8. Trialing workspaces retain Growth entitlements (no change to `entitlementsFor()` for `TRIALING` status).
9. Add reports pagination: `GET /api/reports?range=90d` (default 90 days); use `groupBy` aggregates instead of unbounded `findMany`.

**14-day notice requirement:** Send email to all affected Starter users 14 days before `PLAN_ENFORCEMENT_ENABLED` is set to `true` in production. Email must explain: what is changing, when, and what plan they can upgrade to.

**Existing functionality to reuse:** `featureAllowed()`, `featureUnavailableMessage()`, `PLAN_FEATURE_CODE`, `lowestPlanWith()` — all in `api/src/plans.ts`. Pattern already applied to custom email domain and templates.

**Files to modify:**
- `api/src/index.ts` — add `featureAllowed()` checks to job/report/M-Pesa routes; add reports pagination.
- `web/src/QuoteWorkspace.tsx` — handle 403 `PLAN_FEATURE_CODE` with upgrade modals.
- `.env.prod.example` — add `PLAN_ENFORCEMENT_ENABLED=false`.

**Acceptance criteria:**
- Starter plan user: `POST /api/jobs` returns 403 with `PLAN_FEATURE_UNAVAILABLE` code.
- Starter plan user: `GET /api/reports` returns 403.
- Trialing user: both succeed (Growth entitlements).
- Growth plan user: both succeed.
- `GET /api/reports` with no `range` parameter defaults to 90 days.
- `error.code` propagated to frontend; upgrade prompt shown (not generic error toast).
- All existing `api/tests/plans.test.ts` tests pass.

---

## Phase 0.3 — Credentials and External Integrations

**Business objective:** Activate email delivery and subscription billing in production so the product can charge customers.

**Functional requirements:**
1. Configure `RESEND_API_KEY` and verified sender domain in production.
2. Activate NCBA merchant account for subscription billing and invoice collection.
3. Enable `DOCUMENT_DESIGN_ENABLED=1`, `SERVER_PDF_ENABLED=1`, `EMAIL_PDF_ATTACH_ENABLED=1` in production.
4. Verify end-to-end email delivery: OTP, quote email, invoice email, receipt.
5. Verify NCBA STK Push flow: subscription payment, invoice collection.

**Files:** Environment configuration only (not committed to source control).

**Acceptance criteria:**
- `GET /api/superadmin/operations` shows Resend as `connected`.
- A subscription payment via M-Pesa sets `Subscription.status = ACTIVE`.
- OTP email delivered to a test address.
- Server PDF renders correctly in production.

**⚠️ Product owner decision: when to publicly promote the pricing page and payment.** NCBA activation must precede promotion.

---

## Phase 0.4a — Additive Multi-Organisation Migration

**Business objective:** Add `OrganisationMembership` junction table and backfill existing data. Keep all existing columns and behaviour unchanged. This phase is fully reversible.

**What changes in this phase:**
- Add `OrganisationMembership` table.
- Backfill rows from `User.organisationId` and `User.teamRole` (every user with an org gets one membership row).
- Add `User.activeOrganisationId` nullable column (initially null for all users).
- Add `POST /api/auth/switch-org` and `GET /api/auth/memberships` endpoints.
- **Keep `getOrganisationId()` reading `User.organisationId` — no behaviour change.**
- **Keep `requireTeamRole()` reading `User.teamRole` — no behaviour change.**

**What does NOT change in this phase:**
- `getOrganisationId()` still uses `User.organisationId` (old column).
- `requireTeamRole()` still uses `User.teamRole`.
- No call sites updated.
- Zero tenant isolation risk.

**Backfill tie-break for `OrganisationMembership.joinedAt`:** Use `User.createdAt` for the owner membership row to avoid identical timestamps from a batch insert.

**Rollback:** Drop the `OrganisationMembership` table; remove `activeOrganisationId` column. The old schema is unchanged and still authoritative.

**Acceptance criteria:**
- All existing tests pass (zero regression).
- Every user with an `organisationId` has a corresponding `OrganisationMembership` row after backfill.
- `POST /api/auth/switch-org` updates `User.activeOrganisationId`.
- `GET /api/auth/memberships` returns the user's membership list.
- `getOrganisationId()` still returns the same org as before the migration for every user.

**Migration requirements:** Additive only. `pg_dump` before migration.

---

## Phase 0.4b — Authorisation Cutover and Invitation Acceptance

**⚠️ PO-1 decision (active org: User vs Session) and PO-11 decision (multi-owner rule) required before this phase begins.**

**Business objective:** Switch `getOrganisationId()` to use `OrganisationMembership`, convert all 18 `teamRole` call sites to membership lookups, and build the previously missing invitation acceptance flow.

**What changes in this phase:**
1. Rewrite `getOrganisationId()` to use three-tier resolution:
   - Tier 1: `User.activeOrganisationId`
   - Tier 2: `organisation.findFirst({ where: { ownerId: userId } })` — preserved from current implementation
   - Tier 3: `OrganisationMembership.findFirst({ where: { userId }, orderBy: [{ role: 'OWNER first' }, { joinedAt: 'asc' }, { id: 'asc' }] })`
2. Update `requireTeamRole()` to query `OrganisationMembership.role`.
3. Convert all 18 `teamRole` reference sites (see call-site inventory in API architecture document).
4. Build invitation acceptance: `GET /api/team/invitations/lookup?token=`, `POST /api/team/invitations/:id/accept`, invitee-facing frontend route.
5. Invitation acceptance creates an `OrganisationMembership` row for the invitee.
6. Deprecate `User.teamRole` column (retained but no longer written post-cutover; removed in a Phase 1 cleanup migration).

**Regression test requirement:** For every existing user, `getOrganisationId()` must return the same `organisationId` before and after this phase. This is a mandatory test run before go-live.

**Acceptance criterion (Phase 0.4b completion):**
- `grep -rn "\.teamRole" api/src/` returns zero results.
- All 27+ tenant isolation tests pass.
- All adversarial tests for the four inline guards (lines 5081, 5347, 5351, 5361) pass.
- Invitation acceptance happy path: token lookup → accept → `OrganisationMembership` row created.
- Resolution continuity: same org returned for all users pre- and post-cutover.

**Rollback:** Revert `getOrganisationId()` to query `User.organisationId`; revert `requireTeamRole()` to query `User.teamRole`. Both old columns retained through Phase 0.4b for exactly this reason.

---

## Phase 1 — iQuote Business and Shared Platform Improvements

**Business objective:** Complete the existing product to market-ready quality and add AI-assisted quote drafting.

### Phase 1.1 — Product Catalogue Frontend Completion

**Scope:** Surface the 15 new `ServiceItem` fields (SKU, ISBN, publisher, gradeLevel, subcategory, etc.) that have been in the schema since migration `20261128000000` but are not yet displayed in the frontend.

**Note:** All 15 fields already exist in the production schema (migration `20261128000000`). No schema changes required for this phase.

**Files to modify:** `web/src/QuoteWorkspace.tsx`

**Acceptance criteria:** Bookshop item with ISBN/publisher/gradeLevel visible and editable in catalogue detail. Build passes.

---

### Phase 1.2 — AI Quote Drafting (Text Input)

**⚠️ PO-5 decision required (Anthropic Claude — recommend confirming before this phase begins).**

**Scope:** Wire `POST /api/quotes/ai-draft` using the existing `ai-quote.ts` validator.

**AI quota:** 100 AI drafts per workspace per month (Growth); 500 per month (Team); unlimited for TRIALING workspaces. Use `quotaState()` and `startOfMonthEAT()` helpers — same pattern as `quotesPerMonth`.

**New entitlements required in `plans.ts`:**
- `aiDraft: boolean` (feature gate)
- `aiDraftsPerMonth: number` (quota: `GROWTH: 100`, `TEAM: 500`)

**Model identifier:** Configured via `ANTHROPIC_MODEL` environment variable. Do not hardcode a model name.

**Files to modify/create:**
- `api/src/routes/ai.ts` — new route file.
- `api/src/plans.ts` — add `aiDraft` and `aiDraftsPerMonth` to `Entitlements`.
- `api/prisma/schema.prisma` — add `AiDraftLog` model + migration.
- `web/src/QuoteWorkspace.tsx` — AI draft modal + draft review screen.
- `api/tests/ai-draft.test.ts` — new test file.
- `.env.prod.example` — add `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.

**Must preserve:** `validateProposal()`, `priceAppearsInText()`, `PROPOSE_QUOTE_TOOL` from `api/src/ai-quote.ts`. These must not be replaced or bypassed.

**Acceptance criteria:**
- Given text "Quote for Mwangi: 2 reams A4 paper at 500 each" → AI returns a draft with correct line.
- Given a price the AI invented (not in catalogue or text) → `needsPrice = true`, `unitPrice = 0`.
- Starter user: 403 with upgrade prompt.
- Monthly quota enforced: 101st draft in a month → 403 with `PLAN_LIMIT_CODE`.
- `AiDraftLog` row created after each call.

---

### Phase 1.3a — Snap to Quote: Deterministic Document Intake (PDF + XLSX)

**Scope:** `POST /api/quotes/document-draft` for text-based PDFs and Excel spreadsheets. No OCR required.

**Processing paths:**
- **PDF (text-based):** Use `pdf-parse` or `pdfjs-dist` for deterministic text extraction. No external API call.
- **XLSX/XLS:** Use the `xlsx` library for structured row parsing.

**Files to create/modify:**
- `api/src/document-intake.ts` — file type detection, routing, extraction.
- `api/src/index.ts` — mount the new endpoint.
- `web/src/QuoteWorkspace.tsx` — document upload modal + extracted text review.

**Acceptance criteria:**
- Upload a text-based PDF → text extracted; AI draft generated.
- Upload an XLSX spreadsheet → items parsed; AI draft generated.
- 10MB+ file → 413.
- Unsupported MIME type → 415.
- Scanned (image-only) PDF → 422 with guidance to use Phase 1.3b (once available).

---

### Phase 1.3b — Snap to Quote: OCR for Images and Scanned PDFs

**⚠️ Blocked on PO-6 (OCR provider selection) and the 20-document benchmark spike.**

**OCR acceptance gate (must pass before this phase begins):**
- Test against a benchmark set of at least 20 real Kenyan supplier documents (school booklists, printed RFQs, handwritten lists).
- Minimum 80% field-extraction accuracy.
- Verify AWS Textract availability in `af-south-1`; document fallback region and cost implications.

**Scope:** Add image (JPEG, PNG, WEBP) and scanned-PDF support to the document intake pipeline.

---

### Phase 1.4 — Supplier Contact Management

**Scope:** Complete the `Supplier` model that was added in migration `20261128000000` but has no API endpoints or UI.

**Note on naming:** The existing model is `Supplier` in production. Consider renaming to `SupplierContact` in this phase's migration (before Phase 2 `MarketplaceProfile` is built) to reduce naming ambiguity. This is a recommended but non-blocking decision.

**Database changes (additive):**
- Add `archivedAt DateTime?` to `Supplier` model.
- Add optional `supplierId String?` FK to `ServiceItem` → `Supplier`.

**API changes:** 5 new endpoints under `/api/suppliers`.

**Acceptance criteria:** CRUD for suppliers works. Tenant isolation: supplier A cannot view supplier B. Archive/restore works.

---

### Phase 1.5 — Admin-Configurable Industry Packs

**Scope:** Move industry pack definitions from TypeScript code (`api/src/industry-packs.ts`) into the database.

**Safe backfill procedure:**
- Add `IndustryPackItem.source: 'SYSTEM' | 'TENANT'` field.
- Add `ServiceItem.packKey String?` and `packItemKey String?` for provenance.
- Seed only if no items with `source = 'SYSTEM'` exist for that org + pack combination.
- **Never re-seed after Phase 1.6.** The seed is a one-time migration.
- Existing `ServiceItem` rows where `isStarter = true` receive a `source = 'SYSTEM'` label during the migration backfill by matching name + category against the code pack definitions.

**Acceptance criteria:**
- Superadmin can add a new industry pack via API.
- New pack appears in onboarding dropdown without redeploy.
- Existing registrations continue to work (pack matching unchanged).
- Tenant customisations (items added after registration) are not overwritten.

---

### Phase 1.6 — Missing Industry Packs

**Scope:** Add the remaining verticals (agrovets, office/institutional supplies, lab/medical equipment, industrial/manufacturing, universities/TVET) using the Phase 1.5 admin interface. No code changes if Phase 1.5 is complete; data-only additions.

---

## Phase 2 — Marketplace (iQuote Market)

**⚠️ HARD GATE: `docs/marketplace/DECISION_RECORD.md` must contain a signed GO or NARROW decision before ANY Phase 2 engineering begins. Phase 2 has NO calendar start date.**

**On NARROW:** Phase 2 scope must be re-estimated against the narrowed category and geography before scheduling. Allow 2–4 weeks of re-planning.

**On STOP:** Phases 2–5 are cancelled. Phase 1 is the final engineering scope for iQuote 2.0.

### Phase 2.1 — Marketplace Profile Registration
Schema: `MarketplaceProfile` (additive migration). Superadmin verification flow. Pilot cohort flag.

### Phase 2.2 — RFQ Creation and Management
Schema: `RFQ`, `RFQStatus` enum, `RFQLineItem` model (structured line items; enables partial awards). Note: `RFQ.lineItems Json?` must be added to support `RFQAward.lineItemIndices`.

### Phase 2.3 — Supplier Discovery and Invitations
Schema: `RFQInvitation`, `InvitationStatus` enum. Matching algorithm. GIN index on `serviceCategories` and `coverageAreas` JSON columns required before go-live.

### Phase 2.4 — Supplier Proposals
**⚠️ PO-11 required before this phase begins (revised-proposal model: remove `invitationId @unique`, add `revisionNumber`).**
Schema: `MarketplaceProposal` with `revisionNumber Int @default(1)`, `@@unique([invitationId, revisionNumber])`, `contactName/Phone/Email` fields (populated at submission, revealed only on award). `ProposalStatus` enum.

### Phase 2.5 — Comparison, Partial Award, and Audit Trail
Schema: `RFQAward`, `MarketplaceAudit`, `AuditAction` enum. Contact reveal on award. Privacy: buyer receives `contactName/Phone/Email` only after award.

### Phase 2.6 — Purchase Orders
Schema: `PurchaseOrder`, `PurchaseOrderItem`, `POSequence` (race-safe sequence, analogous to `QuoteSequence`). `MarketplaceProposal.convertedQuoteId String? @unique` enforces one quote per proposal.

### Phase 2.7 — Fulfilment
PO lifecycle: ISSUED → ACCEPTED → FULFILLED → ACKNOWLEDGED on buyer receipt. Delivery records support dispatch, partial receipts, private PDF/image evidence, and a supplier-owned draft invoice on full receipt. `receivedAt` distinguishes buyer receipt from supplier acceptance.

### Phase 2.8 — Disputes
Buyers and suppliers can raise disputes on their purchase orders, exchange participant-only messages, and attach private PDF/image evidence. Superadmins can review, escalate, resolve, and message disputes; status changes and admin messages are audited. `RESOLVED` is terminal.

### Phase 2.9 — Superadmin Marketplace Moderation
Superadmin views: all RFQs, proposals, audit trail. Supplier profile verification/rejection.

---

## Phase 3 — Commercial Architecture (Outline Only)

**⚠️ Blocked on Phase 2 validation results AND a separate pricing-and-entitlement architecture document.**

**Do not extend `PlanName = 'STARTER' | 'GROWTH' | 'TEAM'` for Phase 3.** Marketplace monetisation requires a separate pricing design (possibly a `Plan` DB table with an `addOns Json` column, or a separate `Subscription` row per product axis).

**All Phase 3 price figures are unvalidated placeholders:**
- Supplier subscription: KES 2,500/mo (placeholder)
- Priority listing: KES 500/mo (placeholder)
- Lead credit: KES 300/invitation (placeholder)

These numbers must be set from Stage 12 market evidence. Do not encode them in schema defaults or hardcoded constants.

**Payment constraint:** iQuote must not receive, hold, or disburse supplier transaction funds. All buyer-to-supplier payments use the `PaymentConfirmation` model (buyer records a confirmation; iQuote records it). This keeps iQuote outside CBK PSP licensing requirements.

Phases 3.1–3.3 are outline only. Estimation requires Phase 2 validation results.

---

## Phase 4 — Institutional Procurement (Outline Only)

**⚠️ Blocked on Phase 2 completion AND a Stage 12-equivalent validation for institutional buyers.**

Institutional procurement (county governments, schools, parastatals) is a different market segment with different regulatory requirements (PPRA compliance). Phase 4 is outline only until a formal validation gate is passed. Phases 4.1–4.4 are not estimated.

---

## Phase 5 — Industry Expansion

**Scope:** Phase 5 absorbs the former Phase 1.6 missing-pack scope. Add database-backed packs for
agriculture/agrovets, office/institutional supplies, medical/laboratory equipment,
industrial/manufacturing, education/TVET, and professional services. Each pack needs 10–20 useful
starter items, match keywords, and at least one quote template. Use an additive data migration so
the packs exist after production migration; verify public type listing and workspace pack resolution.

**Dependency:** Phase 1.5 database-backed industry packs. The data work can run in parallel with
Phase 2 engineering. Phase 5 is the last numbered feature phase in the master plan; production
readiness is a separate gate, and production migrations remain blocked on Phase 0.1 drift/backup/
restore work.

---

## Approximate Gantt (Phases 0 and 1 Only)

```mermaid
gantt
    title iQuote 2.0 — Phases 0 and 1 (Phase 2+ is UNSCHEDULED)
    dateFormat  YYYY-MM-DD
    section Phase 0 — Foundation
    0.1 DB Recovery + Baseline       :0a, 2027-01-01, 7d
    0.2 Plan Enforcement             :0b, after 0a, 10d
    0.3 Credentials + Flags          :0c, after 0a, 14d
    0.4a Additive Org Membership     :0d, after 0a, 7d
    0.4b Auth Cutover + Invite Accept :0e, after 0d, 14d

    section Phase 1 — Product Completion
    1.1 Catalogue UI                 :1a, after 0b, 5d
    1.2 AI Text Draft                :1b, after 0b, 10d
    1.3a PDF + XLSX Intake           :1c, after 1b, 7d
    1.3b OCR (after spike)           :1d, after 1c, 14d
    1.4 Supplier Contacts            :1e, after 0b, 7d
    1.5 Admin Packs                  :1f, after 1e, 14d
    1.6 Missing Packs                :1g, after 1f, 3d

    section Stage 12 — Validation (Parallel Product Activity)
    Stage 12 Demand Validation       :s12, 2027-01-01, 56d

    section Phase 2+ — UNSCHEDULED
    Phase 2+ (blocked on PO-4 gate)  :crit, milestone, 0, 0
```

**Phase 2 has no calendar date.** The gate `docs/marketplace/DECISION_RECORD.md` must be signed before any Phase 2 scheduling.

---

## Product-Owner Approval Decision Points

| ID | Decision Required | Blocks | Required Before |
|---|---|---|---|
| PO-1 | Active org on User vs Session | Phase 0.4a/0.4b design | Before Phase 0.4a starts |
| PO-2 | Supplier/SupplierContact naming | Phase 1.4 | Before Phase 1.4 starts |
| PO-3a | Jobs/Reports/M-Pesa enforcement timing | Phase 0.2 go-live | After data query run |
| PO-3b | Team-seat enforcement | Phase 0.4b | After Phase 0.4b (C2 fix) |
| PO-4 | Stage 12 GO/NARROW/STOP | All of Phase 2 | End of Stage 12 validation |
| PO-4a | NARROW-case handling | Phase 2 planning | On NARROW result |
| PO-5 | AI provider (Anthropic Claude) | Phase 1.2 | Before Phase 1.2 starts |
| PO-6 | OCR provider | Phase 1.3b | After 20-document spike |
| PO-7 | Transaction fee vs subscription | Phase 3 | After Phase 2 validation |
| PO-8 | Institutional procurement timing | Phase 4 | After Phase 2 go-live |
| PO-9 | Customer portal accounts | — | DECIDED: out of scope |
| PO-10 | Production schema drift remediation | Phase 0.1 | Immediate |
| PO-11 | Multi-owner + revised proposals + ownerId deprecation | Phase 0.4b and Phase 2.4 | Before Phase 0.4b starts |

---

## Per-Phase Completion Report Template

Each phase must produce a completion record at:
`.agents/tasks/stage-reports/phase-{NAME}-complete.md`

Contents:
1. Phase name and date completed.
2. Files changed (list).
3. Migrations applied (list).
4. Tests added (count + file).
5. Test results: `npx vitest run` output summary.
6. Product owner decisions resolved.
7. Open items for next phase.
8. Deployment notes (env vars, flags, etc.).
