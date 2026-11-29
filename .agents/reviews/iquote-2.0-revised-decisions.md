# iQuote 2.0 — Revised Product-Owner Decisions

> **Date:** December 2026
> **Source:** Independent architecture review (29 November 2026), reconciliation register, and existing planning documents.
> **Purpose:** Every product-owner decision (PO-1 through PO-11) categorised into four groups so the founder can see what is already decided, what needs sign-off, what is blocked on evidence, and what is out of scope.

---

## Group 1: Already Approved / Decided

These decisions have been made — either explicitly in the planning documents or confirmed by the reconciliation. No further sign-off is needed.

---

### PO-2 — Tenant-Scoped Supplier vs Marketplace Profile (DECIDED)

**Decision:** The existing `Supplier` model (tenant-scoped contact book, created by migration `20261128000000`) and the new `MarketplaceProfile` model (Phase 2, cross-tenant marketplace identity) are **two separate models** with different lifecycles and different access rules.

**Rationale:** Folding them together would force every iQuote Business user to have a marketplace identity. The models have different owners: `Supplier` is owned by the workspace (like `Customer`); `MarketplaceProfile` is owned by the platform.

**Recommendation:** Rename `Supplier` → `SupplierContact` in Phase 1.4 to reduce naming ambiguity before Phase 2 is built. This is a low-risk migration (no API exists yet for `/api/suppliers`). The rename is recommended but not blocking Phase 1.4 planning.

**Impact if deferred:** Increased developer confusion when Phase 2 builds `MarketplaceProfile` alongside an unchanged `Supplier` model.

---

### PO-9 — Customer Portal Accounts (DECIDED: OUT OF SCOPE for 2.0)

**Decision:** Customer portal accounts are **out of scope** for iQuote 2.0. Customers interact via tokenised public links (`/api/public/quotes/:token`, `/api/public/jobs/:token`).

**Rationale:** A second auth system for end-customers adds complexity that is not currently warranted. The tokenised public link approach is simpler, already works, and covers the most important customer interaction (approve a quote, view job progress).

**Personal marketplace buyers** (PO-9 adjacent): Personal buyers for the marketplace use the **same `POST /api/auth/register` flow** with `orgType = PERSONAL`. This creates a standard workspace (personal organisation type) — not a new auth system. This is deliberate.

**Impact if reversed:** Would require a new auth surface, password-reset flow, and customer-scoped data model before Phase 2.

---

### PO-10 — Production Schema Drift (DECIDED: Phase 0.1 Mandatory Deliverables)

**Decision:** Phase 0.1 must produce **seven explicit numbered deliverables** (see Phase 0.1 in the roadmap). No Phase 0.4 work may be scheduled until all seven are checked. `prisma db push` is permanently prohibited against production.

**Rationale:** A dump that has never been restored is a file, not a backup. The existing `prisma migrate deploy` failure on production (`MEMORY.md` note) blocks all future schema migrations until resolved.

---

## Group 2: Recommended, Awaiting Founder Approval

These decisions have a clear recommendation from the architecture review. They need explicit sign-off before the affected phase begins. Each entry states the options, consequences, and the recommendation.

---

### PO-1 — Active Organisation Selection: User-Level vs Session-Level

**Options:**

**Option A: `User.activeOrganisationId` (recommended by the plan)**
Switching org updates a column on `User`. Every session for that user, on every device, immediately switches to the new org. Simple to implement; consistent across devices.

**Option B: Session-scoped active org**
A new column `Session.activeOrganisationId`. Switching org only affects the current browser session. A user can be in workspace A on mobile and workspace B on desktop simultaneously.

**Consequences of A:** A user who switches org on their phone will find their laptop also switched when they next use it. For 2.0 (single-device usage is the norm for Kenyan SMEs), this is acceptable. For marketplace buyers who might switch between buyer/supplier modes on different devices, it could be surprising.

**Consequences of B:** More complex to implement. Each route that calls `getOrganisationId()` must receive a session ID, not just a user ID. This touches every one of the ~40 `getOrganisationId()` call sites. Not necessary for Phase 0.4.

**Recommendation:** Option A for Phase 0.4. Revisit Option B in Phase 2 if multi-device marketplace use proves common. Document the behaviour: switching org affects all devices.

**Blocking:** Phase 0.4 design and migration planning.

**Roadmap impact if deferred past Phase 0.4:** Phase 0.4 cannot proceed until this is resolved.

---

### PO-3a — Jobs/Reports/M-Pesa Enforcement Timing

**Decision required:** When should `PLAN_ENFORCEMENT_ENABLED` be set to `true` for existing deployments?

**Current state:** Zero routes currently enforce `STARTER.jobs = false`, `STARTER.reports = false`, `STARTER.customerMpesa = false` (confirmed by grep). Every existing Starter user currently has these features for free.

**Options:**

**Option A: Enforce immediately on Phase 0.2 deploy (after comms)**
Send a 14-day notice email to affected users. After 14 days, enable the flag. Starter users lose Jobs/Reports creation (can still read existing records).

**Option B: Enforce for new users only; grandfather existing Starter users**
Set `PLAN_ENFORCEMENT_ENABLED = true` for accounts created after a cutoff date. Existing Starter accounts retain access until they actively downgrade or upgrade.

**Option C: Defer enforcement entirely until pricing page is publicly promoted**
No enforcement until the marketing site explicitly publicises plan limits.

**Consequences of A:** Existing Starter users will notice a feature removal. Some will upgrade to Growth (revenue gain); some will churn (risk). Trust depends on how well the communication is handled. This is the approach most consistent with the pricing page already promising these are Growth-only features.

**Consequences of B:** Protects existing users but creates a two-tier Starter plan permanently. Marketing of plan limits becomes confusing. Revenue impact reduced.

**Consequences of C:** Defers the revenue risk but every additional day creates another Starter user who relies on features they haven't paid for.

**Recommendation:** Option A with a 14-day notice period and a grace-upgrade offer (e.g., first three months of Growth at Starter price for affected users). **Run the data query first** (see reconciliation register §8.2) so the founder knows the actual scale.

**Data query required before this decision can be made:**
```sql
SELECT COUNT(DISTINCT j."organisationId") AS starter_orgs_with_jobs
FROM "Job" j
JOIN "Subscription" s ON s."organisationId" = j."organisationId"
WHERE s.plan = 'STARTER';
```

**Blocking:** Phase 0.2 go-live.

**Roadmap impact if deferred:** Pricing page cannot be publicly promoted until enforcement gap is closed.

---

### PO-3b — Team-Seat Enforcement Timing

**Decision required:** When should the `teamMembers` quota be enforced for STARTER workspaces?

**Current state:** `STARTER.teamMembers = 1` in `plans.ts` but `POST /api/team/invitations` does not check seat count. Additionally, invitation acceptance is currently unimplemented (C2 fix required first).

**Prerequisite:** PO-3b cannot be turned on until C2 (invitation acceptance) is built in Phase 0.4b. There is nothing to gate.

**Options:**

**Option A: Enforce with Phase 0.4b (immediately after invitation acceptance is built)**
Once acceptance exists, also enforce the seat limit. Starter workspaces that already have multiple members are notified; excess members can still read but new invitations are blocked.

**Option B: Enforce with a separate Phase 0 substep after 0.4b**
Decouple seat enforcement from invitation acceptance. Keep them as separate deploys with separate comms.

**Recommendation:** Option B. The two have different customer-impact profiles: building acceptance is neutral (users gain a feature); seat enforcement removes a feature. Keep them separate.

**Blocking:** Phase 0.4b (C2 fix must land first).

**Roadmap impact if deferred past Phase 0.4b:** Revenue impact from unlimited free seats; risk is low (most STARTER workspaces are solo users).

---

### PO-4a — What Happens on a Stage 12 NARROW Decision?

**Decision required:** If Stage 12 returns NARROW (the most likely outcome per the plan's own thresholds in `STAGE12_VALIDATION.md` §5), what happens?

**Options:**

**Option A: Re-scope Phase 2 to the validated category and geography; re-estimate before scheduling**
Phase 2 is designed from scratch around the NARROW scope. Requires 2–4 weeks of re-planning before any Phase 2 engineering.

**Option B: Run a second 4–6 week validation pilot before scheduling Phase 2**
A narrowed scope requires real pilot transactions before engineering is estimated. This delays Phase 2 by an additional 6–10 weeks.

**Option C: Proceed with the full Phase 2 design but implement only the validated category first**
Build the full marketplace infrastructure but seed only the validated vertical. Faster to market; risk of overbuilding for an unvalidated need.

**Consequences of A:** Slower. More planning work. Lower risk of building the wrong thing.
**Consequences of B:** Slowest. Highest validation confidence. Best outcome for a resource-constrained founder.
**Consequences of C:** Fastest. Highest risk of wasted engineering if the broader marketplace hypothesis fails.

**Recommendation:** Option A if Stage 12 produces sufficient qualitative evidence (10+ willing buyers, 5+ willing suppliers in the NARROW category). Option B if evidence is thin. Never Option C without at least Option A's re-scoping.

**Blocking:** Phase 2 scheduling.

---

### PO-5 — AI Provider: Anthropic Claude

**Decision required:** Confirm Anthropic Claude as the AI provider for Phase 1.2.

**Current state:** `api/src/ai-quote.ts` already uses Anthropic's `input_schema` tool format in `PROPOSE_QUOTE_TOOL`. This is the primary argument for Anthropic: it minimises rewrite.

**Options:**

**Option A: Anthropic Claude (recommended)**
`PROPOSE_QUOTE_TOOL` works as-is. `claude-3-5-haiku` class models are cost-effective (~$0.001–0.003/draft). The model identifier is set via `ANTHROPIC_MODEL` environment variable; not hardcoded.

**Option B: OpenAI GPT**
Requires rewriting the tool schema from Anthropic `input_schema` format to OpenAI `parameters` format. `gpt-4o-mini` is comparable on cost and tool-use reliability. Adds an OpenAI dependency.

**Consequences of A:** Minimal rewrite. Existing test (`ai-quote.test.ts`) continues to cover `validateProposal()` unchanged. Model can be upgraded by changing an env var.

**Consequences of B:** Additional rewrite scope (1–2 days). No other technical advantage over Option A for this specific use case.

**Recommendation:** Option A — Anthropic Claude with `ANTHROPIC_MODEL` env var. Require a re-benchmark of `validateProposal()` against whatever model is current at Phase 1.2 build time.

**Blocking:** Phase 1.2 (AI quote drafting).

---

### PO-11 — Proposal Negotiation Model and Ownership Precedence

**Decision A: Revised Proposals (before Phase 2.4)**

**Options:**

**Option A-1: Remove `invitationId @unique`; add `revisionNumber Int @default(1)` and `@@unique([invitationId, revisionNumber])` (recommended)**
Suppliers can submit multiple revisions. Audit trail shows each revision as a distinct `PROPOSAL_REVISED` event. The buyer sees the latest version with a "view revision history" toggle. This preserves the audit narrative.

**Option A-2: Withdraw-then-resubmit**
Supplier withdraws the existing proposal (`status = WITHDRAWN`) before submitting a new one. Simpler schema but the audit trail shows an unrelated `PROPOSAL_WITHDRAWN` + `PROPOSAL_SUBMITTED` with no link between them. Loses negotiation context.

**Recommendation:** Option A-1. The marketplace's commercial thesis depends on price discovery through negotiation. A sealed-bid system is not what Kenyan SME procurement looks like. The audit trail must tell a coherent story.

**Decision B: Multi-Owner Organisations (before Phase 0.4b)**

**Options:**

**Option B-1: Exactly one OWNER per organisation (via partial unique index)**
`CREATE UNIQUE INDEX ON "OrganisationMembership"("organisationId") WHERE role = 'OWNER'`. Clean and enforceable at DB level. Requires a UI for ownership transfer (atomic swap).

**Option B-2: Multiple OWNERs permitted; at least one required (application-level enforcement)**
`POST /api/team/members/:id/role` can promote additional users to OWNER. The last OWNER cannot be demoted or removed. Simpler to implement; matches existing `index.ts:6717` behaviour.

**Recommendation:** Option B-2 for 2.0. Multiple owners are simpler and match what small teams expect ("my business partner and I both run this"). Formal ownership transfer (Option B-1) is a Phase 2 consideration.

**Blocking:** PO-11 must be decided before Phase 0.4b and Phase 2.4.

---

## Group 3: Deferred to Validation

These decisions cannot be made responsibly until market evidence exists from Stage 12 validation or Phase 2 results.

---

### PO-4 — Stage 12 GO Decision (Gate for All of Phase 2)

**What is blocked:** All of Phase 2 (Phases 2.1–2.9), all of Phase 3, all of Phase 4.

**What needs to happen first:** `docs/marketplace/STAGE12_VALIDATION.md` framework executed: 20+ buyer interviews, 10+ supplier interviews, a concierge pilot (manual matching of one real RFQ), a written GO/NARROW/STOP decision record signed by the founder and stored in `docs/marketplace/DECISION_RECORD.md`.

**Current state:** Stage 12 has not been conducted. No interviews recorded. No concierge pilot run.

**Recommendation:** Run Stage 12 during the Phase 0 and Phase 1 engineering window (8–12 weeks). Do not start Phase 2 engineering on a calendar date.

---

### PO-6 — OCR Provider Selection

**What is blocked:** Phase 1.3b (image OCR for Snap to Quote).

**What needs to happen first:** A two-week spike testing at least 20 real Kenyan supplier documents (school booklists, printed RFQs, handwritten lists) against the preferred provider. Minimum accuracy threshold: 80% field extraction.

**Note:** Phase 1.3a (PDF text extraction + XLSX parsing) does not require an OCR provider and is not blocked on this decision.

---

### PO-7 — Transaction Fee vs Pure Subscription

**What is blocked:** Phase 3 commercial architecture design.

**What needs to happen first:** Stage 12 validation data on willingness to pay (question 11 in `STAGE12_VALIDATION.md` §2.3: "What would a qualified lead be worth to you?"). All current Phase 3 price figures are unvalidated placeholders.

**Current price figures (placeholders only — do not encode in schema or code):**
- Supplier subscription: KES 2,500/mo
- Priority listing: KES 500/mo
- Lead credit: KES 300/invitation

**Constraint regardless of pricing model:** iQuote must not receive, hold, or disburse supplier transaction funds. All buyer-to-supplier payments are recorded as confirmations only. iQuote must avoid CBK Payment Service Provider licensing.

---

### PO-8 — Institutional Procurement (Phase 4) Timing

**What is blocked:** Phase 4 scope, estimation, and planning.

**What needs to happen first:** A Stage 12-equivalent validation for institutional buyers (county governments, schools, parastatals) and a signed decision record. Without this, Phase 4 is an expensive speculative build.

**Recommendation:** Treat Phase 4 as "outline only" in this plan. If Phase 2 marketplace succeeds and institutional buyers emerge as a significant segment, run a Phase 4 validation before estimation.

---

## Group 4: Explicitly Out of Scope for iQuote 2.0

These are confirmed boundaries. If the product direction changes, a new planning document is required.

---

### Customer Portal Accounts

Customers interact via tokenised public links only. No customer login, no customer dashboard, no customer-side quote management. See PO-9.

### CBK Payment Service Provider Licensing

iQuote does not receive, hold, or disburse supplier transaction funds. The `PaymentConfirmation` model records buyer-to-supplier payment confirmations; it does not create a payment ledger or escrow. This boundary is **permanent** in iQuote 2.0 and must not be crossed in Phase 3 design.

### `/v1/` API Versioning

API versioning is deferred until a third-party developer programme exists. There are no external API consumers in iQuote 2.0.

### DOCX Document Intake

DOCX (Word documents) are not supported in Phase 1.3. Supported formats are JPEG, PNG, WEBP, PDF (text and scanned), XLSX, XLS. DOCX may be added in a future phase if demand is demonstrated.

### eTIMS Compliance (Phase 2.0 Scope)

Kenya Revenue Authority eTIMS compliance is out of scope for iQuote 2.0. The plan records this as R18 in the risk register and will be addressed in Phase 3/4 when the KRA rollout timeline for SMEs is clarified. The existing invoice structure (subtotal, taxTotal, KRA PIN on organisation) is a reasonable foundation.

### Browser-Level End-to-End Tests (Playwright/Cypress)

Browser-level E2E tests are not in the Phase 0–2 scope. The testing strategy covers API integration tests and unit tests. Browser E2E is deferred to a future phase when the UI is more stable.

---

## Decision Tracker

| PO # | Decision | Group | Blocking Phase | Status |
|---|---|---|---|---|
| PO-1 | Active org: User vs Session | Group 2 | Phase 0.4 | AWAITING FOUNDER APPROVAL |
| PO-2 | Supplier vs MarketplaceProfile | Group 1 | — | DECIDED |
| PO-3a | Jobs/Reports/M-Pesa enforcement timing | Group 2 | Phase 0.2 go-live | AWAITING FOUNDER APPROVAL |
| PO-3b | Team-seat enforcement timing | Group 2 | Phase 0.4b | AWAITING FOUNDER APPROVAL |
| PO-4 | Stage 12 GO for Phase 2 | Group 3 | Phase 2 | DEFERRED TO VALIDATION |
| PO-4a | NARROW-case handling | Group 2 | Phase 2 planning | AWAITING FOUNDER APPROVAL |
| PO-5 | AI provider (Anthropic) | Group 2 | Phase 1.2 | AWAITING FOUNDER APPROVAL |
| PO-6 | OCR provider | Group 3 | Phase 1.3b | DEFERRED TO VALIDATION (spike) |
| PO-7 | Transaction fee vs subscription | Group 3 | Phase 3 | DEFERRED TO VALIDATION |
| PO-8 | Institutional procurement timing | Group 3 | Phase 4 | DEFERRED TO VALIDATION |
| PO-9 | Customer portal accounts | Group 1 | — | DECIDED (out of scope) |
| PO-10 | Production schema drift | Group 1 | Phase 0.1 | DECIDED (7 deliverables mandatory) |
| PO-11 | Multi-owner + revised proposals + ownerId deprecation | Group 2 | Phase 0.4b and Phase 2.4 | AWAITING FOUNDER APPROVAL |
