# iQuote 2.0 — Risk Register

> **Status:** Planning document. No code has been changed.
> **Source:** All audit reports, master plan, database design.
> **Likelihood:** H = High / M = Medium / L = Low
> **Impact:** H = High / M = Medium / L = Low

---

## Risk Summary

| ID | Risk | Likelihood | Impact | Priority |
|---|---|---|---|---|
| R01 | Production schema drift blocks all future migrations | H | H | 🔴 Critical |
| R02 | NCBA merchant activation blocks revenue | H | H | 🔴 Critical |
| R03 | Stage 12 demand validation not conducted → marketplace built for no market | H | H | 🔴 Critical |
| R04 | Plan enforcement gap creates upgrade resistance | M | H | 🟠 High |
| R05 | Resend credentials not configured → email non-functional | H | M | 🟠 High |
| R06 | Multi-org migration breaks tenant isolation for existing users | **H** | H | 🔴 Critical |
| R07 | AI price hallucination reaches customer-facing documents | L | H | 🟠 High |
| R08 | Marketplace privacy failure (supplier sees competitor's proposal) | **M** | H | 🔴 Critical |
| R09 | iQuote inadvertently acts as a payment intermediary | M | H | 🟠 High |
| R10 | Supplier model naming confusion (tenant contact vs. marketplace profile) | H | M | 🟡 Medium |
| R11 | Reports endpoint timeout with large tenant data | M | M | 🟡 Medium |
| R12 | index.ts size makes development increasingly difficult | H | M | 🟡 Medium |
| R13 | OCR inaccuracy for handwritten Kenyan documents | M | M | 🟡 Medium |
| R14 | Wildcard SSL not configured → subdomain-based features fail | M | M | 🟡 Medium |
| R15 | Deposit-first invoice workflow incomplete | M | L | 🟢 Low |
| R16 | Stock tracking fields have no enforcement logic | L | L | 🟢 Low |
| R17 | Customer deduplication — no DB unique constraint | M | L | 🟢 Low |
| R18 | eTIMS Kenya compliance not addressed | M | H | 🟡 Medium |
| R19 | Single-instance deployment limits horizontal scaling | L | M | 🟡 Medium |
| R20 | No disaster recovery plan beyond daily pg_dump | M | H | 🟠 High |
| R21 | Team invitation acceptance unimplemented — Phase 0.4b depends on a feature that does not exist | H | M | 🟠 High |
| R22 | AI model identifier hardcoded — if Anthropic deprecates the model, AI endpoint breaks silently | M | H | 🟠 High |
| R23 | OCR cost spike — document upload feature with no spend cap | M | H | 🟠 High |
| R24 | Phase 3 commercial pricing unvalidated — all marketplace pricing is a placeholder | H | H | 🔴 Critical |

---

## Detailed Risk Analysis

### R01 — Production Schema Drift

**Description:** The MEMORY.md note in `.workbuddy-ai/memory/MEMORY.md` explicitly states that `prisma migrate deploy` fails on production. The production database was likely created with `prisma db push` during early development. This means the migration history in `api/prisma/migrations/` does not match the actual production schema.

**Likelihood:** High (the MEMORY.md note is a direct observation, not speculation).

**Impact:** High. Every future Prisma migration will fail to apply until this is resolved. This blocks ALL schema changes in Phase 0–4.

**Mitigation:**
1. Immediately: `prisma migrate status` on production to identify exact drift.
2. If drifted: generate a "resolve" migration using `prisma migrate resolve --applied` to mark existing migrations as applied.
3. Test on a copy of production data before applying to production.
4. Update `deploy.sh` to always use `prisma migrate deploy` (never `db push` in production).

**Owner:** Engineering lead.
**Trigger condition:** Any Phase 0 schema migration fails.

---

### R02 — NCBA Merchant Activation Blocks Revenue

**Description:** The M-Pesa subscription billing and invoice collection code is complete and deployed, but no real money can flow until NCBA activates the merchant account. This is a commercial, not technical, dependency.

**Likelihood:** High (this has been noted as incomplete since Stage 16 in November 2026).

**Impact:** High. iQuote cannot collect subscription revenue or invoice payments until this is resolved.

**Mitigation:**
1. Product owner to escalate NCBA activation as the top commercial priority.
2. In the meantime: use `POST /api/superadmin/workspaces/:id/mark-paid` to manually unlock workspaces for pilot users.
3. Keep `Subscription.simulated = true` for manually-activated workspaces so revenue reports exclude them.

**Owner:** Product owner (bank relationship).
**Trigger condition:** A trial user wants to pay but cannot; workspace locks.

---

### R03 — Marketplace Demand Not Validated

**Description:** Stage 12 demand validation has not been conducted. The validation framework is in `docs/marketplace/STAGE12_VALIDATION.md` but no interviews have been recorded and no concierge pilot has been run. Building marketplace software without validated demand is the primary failure mode described in that document.

**Likelihood:** High risk of building unwanted features if validation is skipped.

**Impact:** High. Building Phase 2 without GO decision would waste weeks of engineering on features no buyer or supplier wants.

**Mitigation:**
1. Product owner must commit to running Stage 12 validation before any Phase 2 engineering starts.
2. Engineering team proceeds with Phase 0 and 1 (foundation and product completion) during the 8-week validation window.
3. If NARROW decision: scope Phase 2 strictly to the validated category and geography.
4. If STOP decision: document the decision and focus on Phase 1 and 3 (AI, commercial).

**Owner:** Product owner (market interviews, concierge pilot).
**Trigger condition:** A Phase 2 engineering stage is started without a written GO decision in `docs/marketplace/DECISION_RECORD.md`.

---

### R04 — Plan Enforcement Gap Creates Upgrade Resistance

**Description:** Starter plan users currently get Jobs, Reports, and M-Pesa customer collection for free, even though the marketing page promises these are Growth-only features. When enforcement is eventually added, existing Starter users will perceive it as a feature removal.

**Likelihood:** Medium (enforcement is deferred; every day of deferral creates another user who relies on the free features).

**Impact:** High. Users will resist upgrading, complain publicly, or churn. Trust damage.

**Mitigation:**
1. Add enforcement before the pricing page is promoted publicly.
2. Send a 30-day advance notice email to existing Starter users explaining the change.
3. Offer a one-time upgrade discount to users who were using restricted features.
4. Add a UI banner: "Jobs and Reports are Growth features — your free trial includes them. When you pay, choose Growth or above."

**Owner:** Product owner (communication decision), engineering (enforcement implementation).
**Trigger condition:** Pricing page publicly promoted while enforcement gap exists.

---

### R05 — Email Delivery Not Configured

**Description:** All email functionality (OTP, quote delivery, invoice delivery, receipt, trial notifications) requires `RESEND_API_KEY` and a verified sender domain. Neither is configured in production (`progress.json` notes this explicitly).

**Likelihood:** High (ongoing since Stage 11).

**Impact:** Medium. The product still works without email (OTP shown on screen in dev mode; quotes shared via link). But revenue-critical flows (subscription trial expiry notification, billing activation) depend on email.

**Mitigation:**
1. Create a Resend account and verify the `trendscore.co.ke` sending domain.
2. Add `RESEND_API_KEY` to production environment variables.
3. Test all email templates against real addresses before promoting the product.

**Owner:** Product owner (Resend account setup).
**Trigger condition:** A user completes registration and never receives their OTP via email.

---

### R06 — Multi-Org Migration Breaks Tenant Isolation

**Description:** Phase 0.4 renames `User.organisationId` → `activeOrganisationId` and introduces an `OrganisationMembership` junction table. The existing 27+ tenant isolation tests depend on `getOrganisationId()` working correctly. If the migration has a bug, cross-tenant data leakage could occur.

**C1 evidence:** The architecture review confirmed that the originally proposed `getOrganisationId()` replacement deleted the `owned` fallback. Without that fallback, any user whose `activeOrganisationId` is null (failed migration, cleared column, race during backfill) is served the wrong workspace. With ~40 call sites in `index.ts`, a silent wrong-org resolution is a cross-tenant data exposure, not just a UX glitch.

**Likelihood:** HIGH (the original plan had a confirmed defect; the migration plan must be executed precisely to avoid the identified exposure; backfill on existing production data introduces real risk of a subset of users being misconfigured).

**Impact:** High. Cross-tenant data leakage is a serious security incident.

**Mitigation:**
1. Use the corrected three-tier `getOrganisationId()` (see api-architecture.md Phase 0.4 section).
2. Run resolution-continuity regression test: snapshot all `{ userId, organisationId }` pairs BEFORE migration, run migration, compare `getOrganisationId()` output for every userId to snapshot AFTER migration. Any mismatch is a blocker.
3. Run the full isolation test suite (`api/tests/`) immediately after the migration, before any public deployment.
4. Use a feature flag (`MULTI_ORG_ENABLED=1`) to gate the org switcher UI while keeping the backend compatible during transition.
5. `pg_dump` before migration; kept for 30 days.

**Owner:** Engineering.
**Trigger condition:** Any tenant isolation test fails after Phase 0.4 migration, or resolution-continuity test shows a mismatch.

---

### R07 — AI Price Hallucination

**Description:** An AI model could invent a price (e.g., set a laptop at KES 50 instead of KES 50,000) and if this reaches a quote sent to a customer, it creates a commercial and legal liability.

**Likelihood:** Low (the existing `validateProposal()` in `ai-quote.ts` is specifically designed to prevent this; `needsPrice = true` on any untrusted line).

**Impact:** High. A quote sent with AI-hallucinated prices creates contractual liability.

**Mitigation:**
1. `validateProposal()` must be called on EVERY AI response before it reaches the quote editor. This is non-negotiable.
2. The draft review UI must clearly highlight lines with `needsPrice = true` (amber badge; cannot create quote until all prices confirmed).
3. The final quote creation from AI draft should re-validate that no `needsPrice = true` lines exist.
4. `AiDraftLog` captures raw AI responses for audit and debugging.

**Owner:** Engineering.
**Trigger condition:** Any AI-drafted quote line reaches the customer without going through `validateProposal()`.

---

### R08 — Marketplace Privacy Failure

**Description:** A supplier could see another supplier's proposal for the same RFQ, allowing them to undercut on price. This destroys trust in the marketplace.

**Threat model (M2 evidence):** A supplier submitting a proposal could, if a privacy bug exists, read another supplier's proposal pricing and undercut them. The marketplace adds ~40 new cross-tenant endpoints with a bidirectional scoping rule (`providerOrganisationId` for suppliers, `rfq.buyerOrganisationId` for buyers) — more complex than the single-direction rule the existing 27 isolation tests verify. One missing `where` clause in one of these endpoints leaks a supplier's pricing to a competitor — the single most commercially damaging data leak this product can suffer.

**Likelihood:** MEDIUM (the risk is not speculative — the existing codebase demonstrates this failure mode at scale in `index.ts`; marketplace adds an order of magnitude more cross-tenant surface).

**Impact:** High. Supplier trust is the marketplace's core value proposition.

**Mitigation:**
1. All marketplace routes must call `marketplaceScopeGuard(organisationId)` before constructing any Prisma query. This is a shared helper (not inline `where` construction).
2. All proposal queries MUST include `where: { providerOrganisationId: scope.organisationId }` for supplier access.
3. No endpoint returns proposals by `rfqId` without verifying the caller is the buyer (via `rfq.buyerOrganisationId`).
4. Cross-organisation marketplace privacy tests: five negative tests (see testing-strategy.md) confirm Org B cannot read Org A data across all five critical marketplace endpoints.
5. Code review mandatory for all marketplace query changes.

**Owner:** Engineering.
**Trigger condition:** Any test shows a supplier can read another supplier's proposal.

---

### R09 — iQuote as Inadvertent Payment Intermediary

**Description:** If iQuote holds funds between buyers and suppliers (even temporarily), it may require a Payment Service Provider licence under Kenyan law (CBK licensing).

**Likelihood:** Medium (a naive payment flow design could inadvertently create this situation).

**Impact:** High. Operating as an unlicensed PSP in Kenya carries significant regulatory and financial penalties.

**Mitigation:**
1. All buyer-to-supplier payments must be recorded as confirmations only (see `PaymentConfirmation` model).
2. iQuote does not receive, hold, or disburse funds in the buyer-supplier transaction.
3. iQuote's own revenue (subscriptions, premium listings) uses NCBA STK directly to iQuote's own account — this is a standard merchant payment, not intermediary handling.
4. Legal review recommended before Phase 3 commercial architecture is finalised.

**Owner:** Product owner (legal review), engineering (payment model design).
**Trigger condition:** Any Phase 3 design creates an escrow or funds-holding mechanism.

---

### R10 — Supplier Model Naming Confusion

**Description:** The existing `Supplier` model (tenant-scoped contact book) will coexist with the new `MarketplaceProfile` model (cross-tenant marketplace registration). These are fundamentally different things but share similar naming. Developers adding new features could confuse them.

**Likelihood:** High (this confusion is already noted in the audit reports and master plan).

**Impact:** Medium. Bugs from using the wrong model; confusing API; misleading documentation.

**Mitigation:**
1. Rename the existing `Supplier` model to `SupplierContact` in Phase 1.4 (before Phase 2 is built, so both models don't exist simultaneously with similar names).
2. Use `MarketplaceProfile` consistently (not `MarketplaceSupplier` or `ProviderProfile`) throughout Phase 2.
3. Document the distinction in schema comments and in the API architecture document.

**Owner:** Engineering (naming decision).
**Trigger condition:** A Phase 2 endpoint accidentally queries `Supplier` (contact book) instead of `MarketplaceProfile` (marketplace registration).

---

### R11 — Reports Endpoint Timeout

**Description:** `GET /api/reports` loads all quotes, customers, jobs, and invoices for a workspace in a single query with no pagination or date range filter. For large workspaces (1,000+ quotes), this will time out.

**Likelihood:** Medium (affects Growth/Team workspaces after several months of usage).

**Impact:** Medium. Reports become unavailable; support burden increases.

**Mitigation:**
1. Add `?range=90d` parameter (or default to 90 days).
2. Add index on `Quote.createdAt` per org.
3. Test with 2,000 quote records.

**Owner:** Engineering.
**Trigger condition:** `GET /api/reports` takes > 5 seconds.

---

### R13 — OCR Inaccuracy for Handwritten Documents

**Description:** Kenyan shopping lists and purchase orders are often handwritten in mixed English/Swahili, sometimes with abbreviations. OCR accuracy for such documents may be insufficient for automatic extraction.

**Likelihood:** Medium (handwritten text is a known OCR challenge).

**Impact:** Medium. Document intake fails; users fall back to manual text entry. This is a usability degradation, not a data integrity risk (the human review step ensures bad extractions are caught before the AI step).

**Mitigation:**
1. The document intake pipeline always shows extracted text to the user for review before the AI step. Users can correct OCR errors.
2. Test with real Kenyan shopping lists before go-live.
3. If Textract confidence < 70%: automatically show the review step with a prominent warning.
4. Consider Google Cloud Vision as an alternative if Textract handwriting accuracy is insufficient.

**Owner:** Engineering (accuracy testing).
**Trigger condition:** OCR confidence below 70% on more than 20% of test documents.

---

### R18 — eTIMS Kenya Compliance Not Addressed

**Description:** The Kenya Revenue Authority is rolling out eTIMS (Electronic Tax Invoice Management System), which will eventually require all VAT-registered businesses to generate electronic tax invoices via KRA-approved software. iQuote's invoices are not yet eTIMS-compliant.

**Likelihood:** Medium (eTIMS rollout is ongoing; exact timeline for SME mandatory compliance unclear).

**Impact:** High. If eTIMS compliance is required and iQuote doesn't support it, customers will switch to compliant software.

**Mitigation:**
1. Monitor KRA eTIMS rollout timeline.
2. Plan `eTIMSRecord` model for Phase 3/4: stores KRA-assigned tax invoice numbers, QR codes, and submission confirmations.
3. The existing invoice structure (subtotal, taxTotal, KRA PIN on organisation) is a good foundation.
4. Consult a Kenyan tax compliance specialist before implementing.

**Owner:** Product owner (compliance decision).
**Trigger condition:** KRA mandates eTIMS for SME software by a specific date.

---

### R20 — No Disaster Recovery Beyond Daily Dump

**Description:** `deploy/backup-restore.sh` performs `pg_dump` and uploads backup. There is no documented Recovery Time Objective (RTO) or Recovery Point Objective (RPO), no offsite backup verification, and no tested restore procedure.

**Likelihood:** Medium (data loss events are rare but not impossible).

**Impact:** High. Loss of customer data would be catastrophic.

**Mitigation:**
1. Test the restore procedure now (before any marketplace launch).
2. Configure automated backup verification (pg_restore to a temporary database to check backup integrity).
3. Store backups in a separate location (not the same VPS).
4. Document RTO/RPO targets and share with product owner.
5. Consider PostgreSQL streaming replication to a standby server for near-zero RPO.

**Owner:** Engineering + product owner.
**Trigger condition:** Any production data loss event.

---

### R21 — Team Invitation Acceptance Unimplemented

**Description:** Phase 0.4b depends on a team invitation acceptance flow that does not currently exist. This is not a modification of existing code — it is a new feature build. `TeamInvitation.acceptedAt` is read in two places in `index.ts` but written nowhere. No `accept-invite` route exists. No frontend accept screen exists.

**Likelihood:** HIGH (confirmed unimplemented — grep of the codebase shows zero write sites for `TeamInvitation.acceptedAt`).

**Impact:** MEDIUM (delays Phase 0.4b, which also blocks team-seat enforcement PO-3b, but Phase 0.4a is unblocked).

**Mitigation:**
1. Treat Phase 0.4b as a new feature build, not a refactor. Re-estimate accordingly.
2. The estimate for Phase 0.4 in the roadmap must be revised to include building the full acceptance flow: `GET /api/team/accept-invite?token=:token`, `POST /api/team/accept-invite`, and `web/src/AcceptInvite.tsx`.
3. Phase 0.4b must not be deprioritised — it is the dependency for `OrganisationMembership` seat enforcement.

**Owner:** Engineering.
**Trigger condition:** Phase 0.4b is scheduled without accounting for the unimplemented acceptance flow.

---

### R22 — AI Model Identifier Hardcoded

**Description:** If Anthropic deprecates or renames the model used by the AI quote drafting endpoint, the endpoint breaks silently — requests return an error from Anthropic, which the application may surface as a generic failure with no clear remediation path.

**Likelihood:** MEDIUM (Anthropic has deprecated model names in the past, e.g., `claude-instant-1` → `claude-instant-1.2`; model lifecycle changes are routine).

**Impact:** HIGH (the entire AI quote drafting feature becomes non-functional until the model identifier is updated and the application is redeployed).

**Mitigation:**
1. Set the model identifier via `ANTHROPIC_MODEL` environment variable. Never hardcode it in source.
2. Default value in the codebase: `claude-3-5-haiku-latest` (or the current recommended alias).
3. Rotating to a new model requires only an environment variable change — no code change, no redeployment.
4. Add a startup check: if `ANTHROPIC_MODEL` is not set, log a warning and use the default alias.

**Owner:** Engineering.
**Trigger condition:** Anthropic announces deprecation of the currently-configured model; API calls begin returning model-not-found errors.

---

### R23 — OCR Cost Spike

**Description:** The document upload feature (Snap to Quote, Phase 1.3) calls an external OCR API (AWS Textract or Google Cloud Vision) per document. With no spend cap, an unexpected surge of document uploads — from a single large customer, a scraper, or a misconfigured retry loop — could generate unexpected OCR API costs.

**Likelihood:** MEDIUM (document upload is a new surface; usage patterns are unknown; no cap exists in the current plan).

**Impact:** HIGH (unexpected cloud spend can be significant; a single large customer uploading hundreds of documents per day could generate costs of $50–$500/day depending on page counts).

**Mitigation:**
1. Enforce a cap of **50 document uploads per workspace per month** (Growth plan). Track usage in `Subscription` or a separate `DocumentUploadUsage` counter.
2. Set a CloudWatch billing alert at $50 of OCR spend — notify the product owner immediately.
3. Monitor per-request cost: AWS Textract charges per page ($0.0015/page for text detection). A 10-page document = $0.015. 50 uploads × 10 pages = $0.75/workspace/month — acceptable.
4. Rate-limit the document upload endpoint to prevent retry loops from multiplying costs.

**Owner:** Engineering (cap implementation), product owner (cost threshold approval).
**Trigger condition:** Daily OCR API cost exceeds $20; or any workspace exceeds the 50-upload cap.

---

### R24 — Phase 3 Commercial Pricing Unvalidated

**Description:** All marketplace pricing figures in the planning documents (supplier subscription KES 2,500/mo, priority listing KES 500/mo, lead credit KES 300/invitation) are unvalidated placeholders. No market research has been conducted on willingness-to-pay for a Kenyan SME marketplace. These figures were generated as illustrative examples, not based on competitor analysis, conjoint surveys, or customer interviews.

**Likelihood:** HIGH (no market data exists; the figures are explicitly labelled as placeholders in the revised-decisions document).

**Impact:** HIGH (wrong pricing kills adoption: too expensive → no supplier sign-ups; too cheap → unsustainable revenue; a Phase 3 launch with wrong pricing is commercially catastrophic).

**Mitigation:**
1. Stage 12 validation must include willingness-to-pay interviews (Question 11 in `STAGE12_VALIDATION.md` §2.3: "What would a qualified lead be worth to you?").
2. All Phase 3 price figures must remain labelled as placeholders in all planning documents. Do not encode price points in schema defaults or hardcoded constants.
3. Phase 3 pricing design is a PO-7 decision — it cannot be finalised before Stage 12 validation produces market evidence.
4. At minimum, interview 10 Kenyan suppliers in the target category before setting any launch price.

**Owner:** Product owner (market interviews, pricing decision).
**Trigger condition:** Phase 3 commercial architecture is designed or any price point is encoded in code before Stage 12 validation is complete.

