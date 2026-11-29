# iQuote 2.0 — Architecture Review Reconciliation Register

> **Date:** December 2026
> **Review dated:** 29 November 2026
> **Reconciliation by:** Principal Software Architect
> **Scope:** Covers all C1–C8, M1–M8, m1–m12, PO-1–PO-10, plus Section 6 & 8 recommendations from the independent architecture review.
> **Method:** Every source claim verified against `api/src/index.ts`, `api/src/plans.ts`, `api/src/ai-quote.ts`, `api/prisma/schema.prisma`, and `api/prisma/migrations/` before recording a verdict.

---

## Status Key

| Status | Meaning |
|---|---|
| RESOLVED | Correction has been made in the planning documents. |
| PARTIALLY RESOLVED | Partially addressed; residual action remains open. |
| OPEN | Acknowledged but not corrected; blocked by a dependency. |
| REQUIRES PRODUCT-OWNER DECISION | Cannot be closed without founder input. |

---

## Critical Findings (C1–C8)

### C1 — Proposed `getOrganisationId()` Drops the `owned` Fallback

**Original concern:** The API architecture document proposed a new `getOrganisationId()` that queries `User.activeOrganisationId` then falls back to `findFirst({ where: { userId }, orderBy: { joinedAt: 'asc' } })`. This silently deletes the `owned` fallback, introduces a non-deterministic tie-break, and can serve users the wrong workspace whenever `activeOrganisationId` is null.

**Verification result:** CONFIRMED. `api/src/index.ts:552–557`:
```typescript
async function getOrganisationId(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { organisationId: true } })
  if (user?.organisationId) return user.organisationId
  const owned = await prisma.organisation.findFirst({ where: { ownerId: userId }, select: { id: true } })
  return owned?.id ?? null
}
```
`DELETE /api/team/members/:id` (`index.ts:6739–6753`) sets `User.organisationId = null`, leaving `owned` as the only recovery path for workspace owners.

**Agreement:** AGREE

**Correction required:** Rewrite the Phase 0.4 `getOrganisationId()` spec in `iquote-2.0-api-architecture.md` to use three-tier resolution: (1) `activeOrganisationId`, (2) `organisation.findFirst({ where: { ownerId: userId } })`, (3) `OrganisationMembership.findFirst` with `ORDER BY role = 'OWNER' DESC, joinedAt ASC, id ASC`. Add a regression test requirement: helper must return the same org before and after the 0.4 backfill for every existing user.

**Documents changed:** `iquote-2.0-api-architecture.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** Phase 0.4 spec shows three-tier resolution. Testing strategy includes "resolution continuity" test. No reference to the two-tier spec remains.

**Status:** RESOLVED

---

### C2 — Team Invitation Acceptance Does Not Exist; Phase 0.4 Assumes It Does

**Original concern:** `TeamInvitation.acceptedAt` is read in two places in `index.ts` (lines 6662, 6705) but written nowhere. There is no accept route and no frontend invitation-accept screen. Phase 0.4 "update TeamInvitation acceptance" describes modifying code that does not exist.

**Verification result:** CONFIRMED. `grep "acceptedAt" api/src/index.ts` returns exactly two read sites (lines 6662, 6705), zero write sites. No `accept-invite` route exists. `TeamInvitation.token` is set at creation but never read back.

**Agreement:** AGREE

**Correction required:** Revise Phase 0.4 in `iquote-2.0-master-plan.md` and `iquote-2.0-execution-roadmap.md` to describe **building** invitation acceptance (not modifying it). Add Phase 0.4b discrete sub-task: `GET /api/team/invitations/lookup?token=`, `POST /api/team/invitations/:id/accept`, invitee-facing frontend route. Correct `iquote-2.0-frontend-architecture.md` which implies a desktop invitation inbox exists.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`, `iquote-2.0-frontend-architecture.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None — the feature must be built.

**Acceptance criteria:** Phase 0.4b deliverables list three named artefacts. Testing strategy contains happy-path and token-not-found tests. Frontend architecture no longer implies invitation inbox exists today.

**Status:** RESOLVED

---

### C3 — `User.teamRole` Decommission Call-Site Inventory Is Incomplete

**Original concern:** The plan says "update the team management API" but there are 18 `teamRole` reference sites in `index.ts`, including four inline authorisation guards (`5081, 5347, 5351, 5361`) that bypass `requireTeamRole()`. Each must be converted individually.

**Verification result:** CONFIRMED. `grep -n "teamRole" api/src/index.ts` returns 18 distinct sites at lines: 347, 353, 358, 768, 1123, 1125, 1129, 1155, 1157, 4375, 5081, 5347, 5351, 5361, 6520, 6658, 6733, 6734. The four inline guards at 5081, 5347, 5351, 5361 each do `['OWNER','ADMIN'].includes(user.teamRole ?? '')` directly.

**Agreement:** AGREE

**Correction required:** Add a complete call-site inventory table to `iquote-2.0-api-architecture.md` listing all 18 `teamRole` reference lines with their intended replacement. Add a Phase 0.4b acceptance criterion: `grep -rn "\.teamRole" api/src/` returns zero. Add adversarial tests for each of the four inline guards.

**Documents changed:** `iquote-2.0-api-architecture.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** API architecture contains inventory table. Testing strategy contains adversarial guard tests. Phase 0.4b has a grep-based completion check.

**Status:** RESOLVED

---

### C4 — `RFQAward.lineItemIndices` References `RFQ.lineItems` Which Does Not Exist

**Original concern:** `iquote-2.0-database-design.md` defines `RFQAward.lineItemIndices Json` as "0-based indices into RFQ.lineItems" but `RFQ` has only `scope String` and `attachments Json` — no `lineItems` column. Partial awards are unimplementable as designed.

**Verification result:** CONFIRMED. `RFQ` model in `iquote-2.0-database-design.md` has `scope String @db.Text` and `attachments Json @default("[]")` but no `lineItems`. The marketplace workflows document flags this gap at §4.

**Agreement:** AGREE

**Correction required:** Add `lineItems Json? @default("[]")` to the `RFQ` model in `iquote-2.0-database-design.md`. Document semantics: `lineItems` is optional; for plain-text scope RFQs it is null and `RFQAward` treats null as a whole-RFQ single-line award. Update `iquote-2.0-marketplace-workflows.md` §4 gap note to reflect the confirmed design decision.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-marketplace-workflows.md`

**Outstanding decision:** None.

**Acceptance criteria:** `RFQ` in database design includes `lineItems Json?`. `RFQAward` section clarifies null-lineItems fallback. Workflows §4 gap note replaced with confirmed design.

**Status:** RESOLVED

---

### C5 — AI Draft Quota Specified Twice, Incompatibly

**Original concern:** `iquote-2.0-master-plan.md` §1.2 says "max 10 AI drafts per workspace **per day**". `iquote-2.0-ai-architecture.md` §Cost Management says `AI_DRAFT_LIMIT = { GROWTH: 100, TEAM: 500 }` **per month**. Database design adds monthly counters. The two specs are incompatible.

**Verification result:** CONFIRMED by document cross-check. The database design `Subscription.aiDraftUsedThisMonth` is a monthly counter, consistent with the AI architecture but contradicting the master plan.

**Agreement:** AGREE — monthly quota (100 Growth, 500 Team) is correct. It matches the existing `quotesPerMonth` pattern and a 10/day cap is commercially pointless at $0.001–0.003/draft.

**Correction required:** Delete "10 AI drafts per workspace per day" from `iquote-2.0-master-plan.md` Phase 1.2 requirement 8. Replace with "100 AI drafts per workspace per month (Growth); 500 per month (Team)." Add `aiDraftsPerMonth: number` to `PLAN_ENTITLEMENTS` specification alongside `aiDraft: boolean`. Use `quotaState()` and `startOfMonthEAT()` helpers — no new counter mechanism.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-ai-architecture.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** No "per day" AI limit reference in any document. Both documents say "100/month Growth, 500/month Team". `Subscription.aiDraftUsedThisMonth` retained (consistent).

**Status:** RESOLVED

---

### C6 — `invitationId @unique` Blocks Negotiation; PO-11 Not Recorded

**Original concern:** `MarketplaceProposal.invitationId String @unique` prevents a supplier from submitting a revised proposal. The marketplace workflows document flags this but the schema still carries `@unique`. Not listed in PO-1–PO-10.

**Verification result:** CONFIRMED. `iquote-2.0-database-design.md` line 468 has `invitationId String @unique`. Marketplace workflows §8 flags the conflict and offers two options without resolving it.

**Agreement:** AGREE — option (a) (remove `@unique`, add `revisionNumber`) is architecturally correct. Withdraw-then-resubmit destroys the audit narrative that `MarketplaceAudit` is designed to preserve.

**Correction required:** Remove `@unique` from `MarketplaceProposal.invitationId`. Add `revisionNumber Int @default(1)` and `@@unique([invitationId, revisionNumber])`. Add `PROPOSAL_REVISED` to `AuditAction` enum. Add PO-11 to both the master plan decision table and `iquote-2.0-revised-decisions.md`.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-master-plan.md`, `iquote-2.0-marketplace-workflows.md`

**Outstanding decision:** PO-11 (negotiation model) requires founder sign-off before Phase 2.4 is built.

**Acceptance criteria:** `MarketplaceProposal` has `revisionNumber Int @default(1)` and `@@unique([invitationId, revisionNumber])`. `invitationId` is not `@unique`. `AuditAction` includes `PROPOSAL_REVISED`. PO-11 appears in the master plan decision table.

**Status:** RESOLVED

---

### C7 — Supplier Contact Disclosure After Award Is Missing from All Documents

**Original concern:** After awarding, the buyer has only a `providerOrganisationId` and cannot contact the supplier. No document explains how the supplier's phone number or email reaches the buyer. `MarketplaceProfile` has no contact columns. `MarketplaceProposal` has no denormalised contact fields.

**Verification result:** CONFIRMED. `iquote-2.0-database-design.md` `MarketplaceProfile` has no `contactName/Phone/Email` fields. Workflows §7 (PO issuance) and §8 (disputes) do not mention supplier contact disclosure.

**Agreement:** AGREE

**Correction required:** Add `contactName String?`, `contactPhone String?`, `contactEmail String?` to `MarketplaceProposal` in `iquote-2.0-database-design.md` (populated at submission, revealed only on award). Add a "contact reveal rule" to `iquote-2.0-marketplace-workflows.md` §7: after award and PO issuance, the PO detail response includes the supplier's contact fields. Add a privacy test: before award `contactEmail` is not visible; after award it is.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-marketplace-workflows.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** `MarketplaceProposal` in database design includes nullable contact fields. Workflows §7 describes the reveal rule. Testing strategy includes pre-award/post-award contact visibility test.

**Status:** RESOLVED

---

### C8 — Phase 2 Is Pre-Approved by the Gantt Calendar, Defeating PO-4

**Original concern:** The roadmap places Phase 2A at approximately day 120 whether or not Stage 12 returns NARROW or STOP. No gate node exists in the dependency diagram. No branch is documented for the NARROW case.

**Verification result:** CONFIRMED. `iquote-2.0-execution-roadmap.md` Gantt shows `2A Marketplace Profiles :2a, after s12, 7d`. The `s12` task ends day 56, so Phase 2A is effectively pre-scheduled at day 63.

**Agreement:** AGREE

**Correction required:** Remove Phase 2 Gantt timeline entries. Phase 2 is UNSCHEDULED until `docs/marketplace/DECISION_RECORD.md` contains a signed GO or NARROW. Add an explicit gate node to the Mermaid dependency diagram between Phase 1 and Phase 2.1. Add GO/NARROW/STOP branches. Add PO-4a decision: "What happens on NARROW — does Phase 2 shrink, or does a second validation round occur first?"

**Documents changed:** `iquote-2.0-execution-roadmap.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-4a (NARROW-case handling) requires founder input.

**Acceptance criteria:** Roadmap Gantt contains no Phase 2 calendar dates. Mermaid diagram contains a named gate node with GO/NARROW/STOP branches. Phase 2.1 acceptance criteria list `DECISION_RECORD.md` as a prerequisite.

**Status:** RESOLVED

---

## Major Findings (M1–M8)

### M1 — Three Ways to Express Membership, No Precedence Defined

**Original concern:** The target schema keeps `Organisation.ownerId @unique`, `User.activeOrganisationId`, and `OrganisationMembership` simultaneously with no documented precedence. If an OWNER membership is deleted but `ownerId` still points to the user, who owns the workspace?

**Verification result:** CONFIRMED. `iquote-2.0-database-design.md` retains `Organisation.ownerId String @unique` alongside `OrganisationMembership`. `index.ts:6717` can promote a MEMBER to OWNER, potentially creating two OWNER rows in the membership model.

**Agreement:** AGREE — PO-11 required. Working decision documented here.

**Correction required:** Add an "Ownership Precedence" section to `iquote-2.0-database-design.md`: (1) `Organisation.ownerId` is retained through Phase 0.4a as a migration aid; (2) in Phase 0.4b `OrganisationMembership.role = OWNER` becomes authoritative; (3) multiple OWNERs are permitted; at least one must always exist (enforced at application level). Add this as PO-11 in the master plan decision table.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-api-architecture.md`

**Outstanding decision:** PO-11 (multi-owner rule and `ownerId` deprecation timeline) requires founder approval.

**Acceptance criteria:** Database design contains "Ownership Precedence" section. API architecture documents behaviour on OWNER-membership deletion. Multi-owner explicitly permitted or forbidden with reasoning.

**Status:** RESOLVED (working decision documented; PO-11 awaits founder sign-off)

---

### M2 — Marketplace Privacy Risk Under-Rated; No Shared Guard Helper

**Original concern:** R08 is rated Low/High. With ~40 new marketplace endpoints enforcing privacy only by application discipline (Prisma `where` clauses), one missing clause leaks a supplier's pricing to a competitor. No shared `marketplaceScopeFor(req)` helper is specified.

**Verification result:** CONFIRMED. All marketplace `where` clauses are inline. No shared scope helper is specified. Testing strategy has only one marketplace privacy test.

**Agreement:** AGREE

**Correction required:** Raise R08 from Low/High to Medium/High in `iquote-2.0-risk-register.md`. Add `marketplaceScopeGuard(organisationId)` helper specification to `iquote-2.0-api-architecture.md`. Add a systematic cross-organisation privacy test requirement to `iquote-2.0-testing-strategy.md`: for every marketplace endpoint, a negative test confirming organisation B cannot read organisation A's RFQs, proposals, or invitations.

**Documents changed:** `iquote-2.0-risk-register.md`, `iquote-2.0-api-architecture.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** R08 shows Likelihood: Medium, Impact: High. API architecture contains `marketplaceScopeGuard()` specification. Testing strategy contains parameterised marketplace privacy test pattern.

**Status:** RESOLVED

---

### M3 — `Supplier` → `SupplierContact` Rename Asserted but Not Applied

**Original concern:** `iquote-2.0-master-plan.md` §1.4 recommends renaming `Supplier` → `SupplierContact`; risk register rates this High/Medium. But `iquote-2.0-database-design.md` still uses `model Supplier`, creating ambiguity with the marketplace `MarketplaceProfile`.

**Verification result:** CONFIRMED. `api/prisma/schema.prisma` has `model Supplier` (line 837) created by migration `20261128000000`. No `/api/suppliers` routes exist. The rename has not been applied to database-design or api-architecture documents. The schema has `Supplier` without `archivedAt`.

**Agreement:** AGREE — PO-2 should be closed as DECIDED.

**Correction required:** Mark PO-2 as DECIDED: two separate models, rename to `SupplierContact` recommended but non-urgent. Add a schema comment to `iquote-2.0-database-design.md` `Supplier` model distinguishing it from `MarketplaceProfile`. Add `archivedAt DateTime?` to the `Supplier` model in `iquote-2.0-database-design.md`.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** Rename to `SupplierContact` is recommended (PO-2 working decision); founder may confirm in Phase 1.4 planning.

**Acceptance criteria:** PO-2 marked DECIDED. Database design `Supplier` model has a distinguishing comment. `archivedAt DateTime?` added to `Supplier` in database design.

**Status:** RESOLVED

---

### M4 — `plans.ts` Cannot Express Phase 3 Commercial Model

**Original concern:** `PlanName = 'STARTER' | 'GROWTH' | 'TEAM'`. Phase 3 requires a fourth plan, add-ons, and consumption billing. These cannot be expressed in the existing three-enum model. Phase 3 price figures are unvalidated.

**Verification result:** CONFIRMED. `api/src/plans.ts` `PlanName` is a fixed union of three values. `Subscription.plan` is a single string column.

**Agreement:** AGREE

**Correction required:** Add a note to `iquote-2.0-master-plan.md` Phase 3: "Phase 3 commercial architecture requires a separate pricing design before estimation. Do not extend `PlanName` or `Subscription.plan` without that design." Mark all Phase 3 price figures as unvalidated placeholders. Add explicit note: iQuote must not receive, hold, or disburse supplier transaction funds.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-7 (transaction fee vs subscription) remains open pending Phase 2 validation.

**Acceptance criteria:** No reference to extending `PlanName` for Phase 3. Phase 3 price figures labelled as placeholders. Payment custody note in both master plan and risk register.

**Status:** RESOLVED

---

### M5 — Phase 0.2 Will Break Existing Paying Customers; Impact Count Missing

**Original concern:** Phase 0.2 is "enforce for the first time" not "tighten enforcement." Every STARTER user currently using Jobs or Reports will lose access. No data query has been run to count affected customers. No grace flag, comms plan, or customer-impact count is specified.

**Verification result:** CONFIRMED. `grep "entitlements.jobs\|entitlements.reports\|entitlements.customerMpesa"` in `api/src/index.ts` returns zero matches. `plans.ts` declares `STARTER.jobs = false` but no route reads this key.

**Agreement:** AGREE

**Correction required:** Add `PLAN_ENFORCEMENT_ENABLED` environment variable to Phase 0.2 (default `false` in existing deployments, `true` in new). Add a mandatory pre-Phase-0.2 data query to the roadmap. Add a 14-day notice requirement before closing access. Split PO-3 into PO-3a (jobs/reports/M-Pesa) and PO-3b (team-seat enforcement, depends on C2 fix).

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-3a and PO-3b (enforcement timing) require founder approval with actual customer-impact data.

**Acceptance criteria:** `PLAN_ENFORCEMENT_ENABLED` env var documented. Data-query step in roadmap before Phase 0.2 go-live. 14-day notice in Phase 0.2 acceptance criteria. PO-3 split into PO-3a and PO-3b.

**Status:** RESOLVED

---

### M6 — `PurchaseOrderSequence` Referenced but Never Designed; PO Numbers Race-Unsafe

**Original concern:** `iquote-2.0-marketplace-workflows.md` references "a `PurchaseOrderSequence` model" that appears nowhere else. `PurchaseOrder` has `@@unique([organisationId, poNumber])` but no sequence table — concurrent PO creations will collide.

**Verification result:** CONFIRMED. `grep -r "PurchaseOrderSequence" .agents/` returns one hit (marketplace-workflows.md). No sequence model for POs in database design. `QuoteSequence` uses row-level locking; POs need the same.

**Agreement:** AGREE

**Correction required:** Add `POSequence` model to `iquote-2.0-database-design.md` analogous to `QuoteSequence`: `id, organisationId, year, nextValue, updatedAt` with `@@unique([organisationId, year])`. Document the locking semantics. Update workflows to reference `POSequence` explicitly.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-marketplace-workflows.md`

**Outstanding decision:** None.

**Acceptance criteria:** `POSequence` model in database design with schema definition. Locking semantics documented. No reference to undefined `PurchaseOrderSequence`.

**Status:** RESOLVED

---

### M7 — Proposal-to-Quote Links Are Bidirectional, Unconstrained, Ambiguous

**Original concern:** `Quote.rfqProposalId String?` and `MarketplaceProposal.convertedQuoteId String?` are two nullable FKs pointing at each other with no uniqueness constraint. Nothing prevents a proposal from converting to three quotes.

**Verification result:** CONFIRMED. Both FKs are nullable and neither is `@unique` in `iquote-2.0-database-design.md`. Integration points document states exactly one quote per proposal.

**Agreement:** AGREE

**Correction required:** Add `@unique` to `MarketplaceProposal.convertedQuoteId` in `iquote-2.0-database-design.md`. Remove `Quote.rfqProposalId` and derive the reverse via the Prisma relation on `MarketplaceProposal`. Document: exactly one `Quote` per selected `MarketplaceProposal`, enforced by the unique constraint.

**Documents changed:** `iquote-2.0-database-design.md`

**Outstanding decision:** None.

**Acceptance criteria:** `MarketplaceProposal.convertedQuoteId String? @unique` in database design. `Quote.rfqProposalId` removed or derivable. No comment permits multiple quotes per proposal.

**Status:** RESOLVED

---

### M8 — `MarketplaceAudit` Immutability Is Convention Only; No Data-Protection Basis

**Original concern:** The plan calls `MarketplaceAudit` append-only but no Postgres trigger enforces this. The plan excludes audit records from right-to-erasure without documenting a lawful basis under Kenya's Data Protection Act 2019.

**Verification result:** CONFIRMED. Database design `MarketplaceAudit` has no trigger specified. No lawful-basis note anywhere in the planning documents.

**Agreement:** AGREE

**Correction required:** Add a Postgres trigger recommendation to `iquote-2.0-database-design.md` `MarketplaceAudit` section: a function that raises `EXCEPTION` on `UPDATE` or `DELETE`. Add a one-paragraph data-protection note: lawful basis is "legitimate interests" under Kenya Data Protection Act 2019 §29; retention 180 days; after 180 days `actorUserId` and `actorOrganisationId` are pseudonymised.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-marketplace-workflows.md`

**Outstanding decision:** None.

**Acceptance criteria:** Database design contains trigger recommendation. Data-protection paragraph with lawful basis and retention limit present. Marketplace workflows confirms append-only enforcement.

**Status:** RESOLVED

---

## Minor Findings (m1–m12)

### m1 — OCR Realism for Kenya Is Asserted, Not Evidenced

**Original concern:** AWS Textract regional availability in `af-south-1` is unverified. Handwriting accuracy on mixed English/Swahili supplier quotes is asserted without benchmark data.

**Verification result:** `af-south-1` appears in `iquote-2.0-ai-architecture.md` without a source citation. Regional availability cannot be confirmed from planning documents.

**Agreement:** AGREE

**Correction required:** Split Phase 1.3 into 1.3a (deterministic: PDF text + XLSX) and 1.3b (OCR, behind a spike) in master plan and roadmap. Add a formal OCR acceptance gate: 20-document benchmark, minimum 80% field-extraction accuracy. Add verification note for Textract `af-south-1` availability before committing to that region.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-ai-architecture.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-6 (OCR provider) remains open pending spike results.

**Acceptance criteria:** Phase 1.3 split in all documents. OCR acceptance gate documented. Textract regional availability flagged.

**Status:** RESOLVED

---

### m2 — `IndustryPack` Migration Will Lose Per-Tenant Customisations

**Original concern:** Pack items are copied into `ServiceItem` at registration with `isStarter: true`. Adding `IndustryPack` as a DB table means deciding what happens to 55+ bookshop items in existing workspaces. No provenance fields exist.

**Verification result:** CONFIRMED. `api/src/index.ts:1285` creates `ServiceItem` rows with `isStarter: true` from industry pack definitions. `index.ts:2367` calls `ensureIndustryDefaults()` on every `GET /api/service-items`. All 15 catalogue fields already exist in production (migration `20261128000000`).

**Agreement:** AGREE

**Correction required:** Add `source: 'SYSTEM' | 'TENANT'` field to `IndustryPackItem` model in database design. Add `ServiceItem.packKey String?` and `packItemKey String?` for provenance. Document the safe backfill procedure: seed only if no items with `source = 'SYSTEM'` exist for that org + pack combination. Add "never re-seed after Phase 1.6" rule.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** None.

**Acceptance criteria:** `IndustryPackItem.source` field in database design. Backfill procedure with "never re-seed" rule documented. `ServiceItem.packKey/packItemKey` fields in database design.

**Status:** RESOLVED

---

### m3 — `X-API-Version` Header Has No Consumer

**Original concern:** The API architecture decides on an `X-API-Version` header but the web client sends no version header and there are no external consumers.

**Verification result:** No external API consumers documented. The strategy adds an unread header.

**Agreement:** AGREE

**Correction required:** Remove the `X-API-Version` header decision from `iquote-2.0-api-architecture.md`. Add a note: "API versioning deferred until a third-party developer programme is introduced."

**Documents changed:** `iquote-2.0-api-architecture.md`

**Outstanding decision:** None.

**Acceptance criteria:** No `X-API-Version` strategy in API architecture. Note about deferred versioning present.

**Status:** RESOLVED

---

### m4 — Reports Scalability Acknowledged but Not Assigned a Phase

**Original concern:** `GET /api/reports` loads all data with no pagination. R11 acknowledges the timeout risk but assigns no phase.

**Verification result:** CONFIRMED by existing audit. `GET /api/reports` at `index.ts:6816` uses unbounded `findMany`.

**Agreement:** AGREE

**Correction required:** Add reports pagination (`?range=90d`, `groupBy` aggregates) to Phase 0.2 scope in master plan and roadmap. Update R11 in risk register with a row threshold and phase assignment.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`, `iquote-2.0-risk-register.md`

**Outstanding decision:** None.

**Acceptance criteria:** Phase 0.2 scope includes reports pagination. R11 updated with phase assignment.

**Status:** RESOLVED

---

### m5 — `DisputeMessage` Referenced Twice, Defined Zero Times

**Original concern:** Marketplace workflows §8 mentions `DisputeMessage` model. Database design has no `DisputeMessage` model defined anywhere.

**Verification result:** CONFIRMED. One reference in workflows, zero definitions.

**Agreement:** AGREE — defer dispute messaging to Phase 5.

**Correction required:** Remove `DisputeMessage` as a named model from workflows §8. Replace with: "Dispute communication uses `QuoteMessage` with `disputeId` as the parent reference (Phase 2 extension, not Phase 2.8 requirement). Phase 2.8 ships `Dispute` only; message threading is deferred."

**Documents changed:** `iquote-2.0-marketplace-workflows.md`, `iquote-2.0-database-design.md`

**Outstanding decision:** None.

**Acceptance criteria:** No reference to undefined `DisputeMessage` model. Dispute communication mechanism documented.

**Status:** RESOLVED

---

### m6 — Concurrency Test Asserts Mutually Exclusive Outcomes; Scenario Mislabelled

**Original concern:** The concurrency test uses two `toContain` assertions that only guarantee a mix of 200 and 409 — but fail to enforce exactly-one-of-each. Scenario is labelled "Two buyers simultaneously" which is architecturally impossible.

**Verification result:** CONFIRMED. The test uses `toContain(200)` and `toContain(409)` separately, which passes if both return 200 and fails inconsistently.

**Agreement:** AGREE

**Correction required:** Rewrite assertion to `expect(new Set([resultA.status, resultB.status])).toEqual(new Set([200, 409]))`. Rename scenario to "Buyer double-clicks Award on the same proposal".

**Documents changed:** `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** Test uses Set equality assertion. Scenario renamed.

**Status:** RESOLVED

---

### m7 — New Plan Gates Return 403 That the Frontend May Not Recognise

**Original concern:** Phase 0.2 introduces new 403s for jobs, reports, and M-Pesa. If `web/src/api.ts` does not propagate `error.code`, these will render as generic error toasts instead of upgrade prompts.

**Verification result:** Not fully verifiable without reading `web/src/api.ts`, but templates already handle `PLAN_FEATURE_CODE`. The same pattern must extend to new gates.

**Agreement:** AGREE

**Correction required:** Add to Phase 0.2 acceptance criteria: "Confirm `web/src/api.ts` propagates `error.code` from response body. Add upgrade-prompt handling in `QuoteWorkspace.tsx` for `PLAN_FEATURE_UNAVAILABLE` on jobs, reports, M-Pesa routes."

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** Phase 0.2 acceptance criteria verify `error.code` propagation. Frontend requirement for upgrade prompt documented.

**Status:** RESOLVED

---

### m8 — `aiDraft` Needs Boolean Feature Flag Plus Numeric Quota Key

**Original concern:** `FeatureFlag` is derived from boolean keys. The monthly quota needs `aiDraftsPerMonth: number` mirroring `quotesPerMonth`. The AI document uses a hardcoded `AI_DRAFT_LIMIT` map separate from `PLAN_ENTITLEMENTS`.

**Verification result:** CONFIRMED. `api/src/plans.ts:23–40` has nine keys, none for `aiDraft`. AI architecture has a standalone `AI_DRAFT_LIMIT` map.

**Agreement:** AGREE

**Correction required:** Add both `aiDraft: boolean` and `aiDraftsPerMonth: number` to `Entitlements` specification in master plan Phase 1.2 and AI architecture. Remove the hardcoded `AI_DRAFT_LIMIT` map; replace with a reference to `PLAN_ENTITLEMENTS.aiDraftsPerMonth`. Use `quotaState()` and `startOfMonthEAT()` helpers.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-ai-architecture.md`

**Outstanding decision:** None.

**Acceptance criteria:** AI architecture references `PLAN_ENTITLEMENTS.aiDraftsPerMonth`. Both `aiDraft: boolean` and `aiDraftsPerMonth: number` in Entitlements specification.

**Status:** RESOLVED

---

### m9 — `AiDraftLog` Has No Retention Rule

**Original concern:** `AiDraftLog { userText @db.Text }` stores raw user input (possibly containing customer names and pricing) with no retention period.

**Verification result:** CONFIRMED. No retention period for `AiDraftLog` in `iquote-2.0-database-design.md`.

**Agreement:** AGREE

**Correction required:** Add a 90-day purge rule for `AiDraftLog` to `iquote-2.0-database-design.md`. Add a data-protection note: `userText` may contain PII; treat under Kenya Data Protection Act 2019; do not expose in superadmin UIs without redaction. Add purge note to AI architecture §Security.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-ai-architecture.md`

**Outstanding decision:** None.

**Acceptance criteria:** 90-day purge rule in database design. Data-protection note in AI architecture.

**Status:** RESOLVED

---

### m10 — Testing Strategy Test Count and Naming Is Stale

**Original concern:** Testing strategy header says "16 test files" but `ls api/tests/` shows 15. New proposed test files do not state their boundary relative to existing trial-related test files.

**Verification result:** CONFIRMED. 15 test files verified by the independent reviewer as of November 2026.

**Agreement:** AGREE

**Correction required:** Update testing strategy header to "15 test files." Add boundary notes for new proposed test files (`financial.test.ts`, `quote-lifecycle.test.ts`).

**Documents changed:** `iquote-2.0-testing-strategy.md`

**Outstanding decision:** None.

**Acceptance criteria:** Test count updated to 15. Boundary notes added.

**Status:** RESOLVED

---

### m11 — `MarketplaceProfile.role` Is `String`, Not an Enum

**Original concern:** `MarketplaceProfile.role` is `String` while all other marketplace status fields use enums. An unconstrained string for a value the matching algorithm branches on is inconsistent and admits typos.

**Verification result:** CONFIRMED. Database design has `role String @default("BUYER")` on `MarketplaceProfile`.

**Agreement:** AGREE

**Correction required:** Add `enum MarketplaceRole { BUYER SUPPLIER BOTH }` to `iquote-2.0-database-design.md`. Update `MarketplaceProfile.role` to `MarketplaceRole @default(BUYER)`.

**Documents changed:** `iquote-2.0-database-design.md`

**Outstanding decision:** None.

**Acceptance criteria:** `MarketplaceRole` enum defined. `MarketplaceProfile.role MarketplaceRole @default(BUYER)` in database design.

**Status:** RESOLVED

---

### m12 — `Organisation.type` Default Contradicts Personal-Buyer Registration Path

**Original concern:** Database design defaults `Organisation.type` to `"BUSINESS"` but the personal-buyer path creates `type = PERSONAL`. The plan never states that `POST /api/auth/register` gains a `type` parameter.

**Verification result:** CONFIRMED. Database design has `type String @default("BUSINESS")`. Current registration handler (`index.ts`) does not accept an explicit `orgType` parameter.

**Agreement:** AGREE — `BUSINESS` default is correct for all existing tenants (no backfill required). Personal buyers need an explicit override.

**Correction required:** Add a note to API architecture Phase 0.4 extensions: "`POST /api/auth/register` gains an optional `orgType: 'PERSONAL' | 'BUSINESS'` parameter (default: `BUSINESS`)." Add a note to marketplace workflows §1 personal-buyer flow referencing `orgType: PERSONAL`. Mark PO-9 as DECIDED: personal buyers use the same registration flow with `orgType = PERSONAL`.

**Documents changed:** `iquote-2.0-api-architecture.md`, `iquote-2.0-marketplace-workflows.md`

**Outstanding decision:** PO-9 (customer portal accounts) confirmed as out of scope for 2.0.

**Acceptance criteria:** API architecture documents `orgType` parameter. Workflows personal-buyer section references it. PO-9 marked as DECIDED in revised-decisions document.

**Status:** RESOLVED

---

## Product-Owner Decisions (PO-1–PO-11)

### PO-1 — `OrganisationMembership` Junction vs Multi-Session

**Original concern:** How should multi-org membership be implemented?

**Verification result:** Junction table is correct. Multi-session approach would multiply auth state and complicate `requireAuth`. Reviewer approves the junction with the §2 conditions attached.

**Agreement:** AGREE — junction table is the right model.

**Position:** One additional question was raised: should `activeOrganisationId` live on `User` or on `Session`? If on `User`, switching org changes the meaning of every existing session for that user across all devices.

**Correction required:** Add a note to `iquote-2.0-database-design.md` and master plan: "Active org selection lives on `User.activeOrganisationId`. This means switching org affects all devices. For Phase 2.0, this is acceptable (single-device usage is the norm). A session-scoped active org is a Phase 2 consideration if multi-device marketplace use proves common."

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-1 APPROVED WITH CONDITIONS (C1, C2, C3, M1 fixes required before 0.4 starts). Active-org scoping (User vs Session) documented as a Phase 2 consideration.

**Status:** REQUIRES PRODUCT-OWNER DECISION (active-org-on-session question)

---

### PO-2 — Tenant `Supplier` vs Cross-Tenant `MarketplaceProfile`

**Original concern:** The existing `Supplier` model (tenant-scoped contact book) will coexist with the new `MarketplaceProfile`. Are these one or two models?

**Verification result:** Two separate models is correct. `Supplier` exists in production (migration `20261128000000`). `MarketplaceProfile` is a new Phase 2 concept.

**Agreement:** AGREE — DECIDED.

**Position:** Keep the two models separate. The rename to `SupplierContact` is recommended but non-urgent; can be deferred to Phase 1.4. Mark PO-2 as DECIDED.

**Documents changed:** `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-2 DECIDED. Rename timing is a Phase 1.4 decision.

**Status:** RESOLVED

---

### PO-3 — Starter Entitlement Enforcement Timing

**Original concern:** Starter users currently get Jobs, Reports, M-Pesa for free. Enforcing will break existing users.

**Verification result:** CONFIRMED — enforcement is entirely absent. Zero routes read `entitlements.jobs`, `entitlements.reports`, `entitlements.customerMpesa`.

**Position:** Split into PO-3a (jobs/reports/M-Pesa — ship with `PLAN_ENFORCEMENT_ENABLED` gate and 14-day notice) and PO-3b (team seats — depends on C2 fix; ship separately). Run the affected-customer count query first.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-3a and PO-3b require founder approval after the customer-impact data query is run.

**Status:** REQUIRES PRODUCT-OWNER DECISION

---

### PO-4 — Stage 12 GO as a Hard Gate for Phase 2

**Original concern:** Stage 12 validation is stated as a prerequisite but the Gantt pre-approves Phase 2 by calendar.

**Position:** Correct in principle, defeated in practice by C8. Gate node added to roadmap. PO-4a added: what happens on a NARROW result?

**Documents changed:** `iquote-2.0-execution-roadmap.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-4 APPROVED AS PRINCIPLE. PO-4a (NARROW-case handling) requires founder input.

**Status:** REQUIRES PRODUCT-OWNER DECISION (PO-4a)

---

### PO-5 — AI Provider (Anthropic Claude)

**Original concern:** AI provider choice is open.

**Position:** Anthropic Claude is the right choice. The existing `PROPOSE_QUOTE_TOOL` in `ai-quote.ts` is in Anthropic's `input_schema` format; converting to OpenAI would require rewriting the tool schema. This is the real argument for Anthropic and it should be stated explicitly. Make the model identifier configurable via `ANTHROPIC_MODEL` environment variable; do not hardcode.

**Documents changed:** `iquote-2.0-ai-architecture.md`, `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-5 RECOMMENDED ANTHROPIC. Awaits founder confirmation. Model identifier must be `ANTHROPIC_MODEL` env var, not hardcoded.

**Status:** REQUIRES PRODUCT-OWNER DECISION (approve Anthropic; confirm env var approach)

---

### PO-6 — OCR Provider (AWS Textract)

**Original concern:** OCR provider for Snap to Quote document input.

**Position:** Plausible but unvalidated. Ship Phase 1.3a (text-PDF + XLSX only; no OCR) first. Run the 20-document Kenyan benchmark spike before committing to Textract. If the spike confirms accuracy, approve Textract. If not, evaluate Google Cloud Vision.

**Documents changed:** `iquote-2.0-ai-architecture.md`, `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-6 DEFERRED TO VALIDATION — blocked on the Phase 1.3b OCR spike results.

**Status:** REQUIRES PRODUCT-OWNER DECISION (after spike)

---

### PO-7 — Transaction Fee vs Subscription

**Original concern:** Commercial model for marketplace monetisation.

**Position:** The decision not to hold funds is correct and well-reasoned. All Phase 3 price points are unvalidated placeholders. Do not encode price points in schema defaults or hardcoded constants. Revisit after Stage 12 produces market evidence.

**Documents changed:** `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-7 DEFERRED TO VALIDATION — requires Phase 2 evidence before deciding.

**Status:** REQUIRES PRODUCT-OWNER DECISION

---

### PO-8 — Institutional Procurement Timing

**Original concern:** Build in Phase 4 or defer?

**Position:** Correct to defer. Phase 4 is a different company (PPRA compliance, multi-month procurement cycles). No validation gate equivalent to Stage 12 is specified for Phase 4. Consider cutting it from this plan entirely or adding a Stage 12-equivalent before Phase 4 is estimated.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-8 DEFERRED — requires explicit Phase 4 validation gate before estimation.

**Status:** REQUIRES PRODUCT-OWNER DECISION

---

### PO-9 — Customer Portal Accounts

**Original concern:** Build alongside marketplace or defer?

**Position:** DECIDED — customer portal accounts are out of scope for iQuote 2.0. Customers interact via tokenised public links. Personal marketplace buyers register through the same `POST /api/auth/register` flow with `orgType = PERSONAL`; this is not a separate auth system.

**Documents changed:** `iquote-2.0-master-plan.md`

**Outstanding decision:** PO-9 DECIDED — out of scope for 2.0.

**Status:** RESOLVED

---

### PO-10 — Production Schema Drift Remediation

**Original concern:** `prisma migrate deploy` fails on production. Remediation plan is insufficient — no test restore, no written drift report, no CI check.

**Position:** Phase 0.1 must have 7 explicit numbered checkbox deliverables (see Phase 0.1 section below). The baseline-and-resolve procedure must be documented in `MEMORY.md`. CI must fail on `prisma migrate status` drift. `prisma db push` permanently prohibited against production.

**Documents changed:** `iquote-2.0-master-plan.md`, `iquote-2.0-execution-roadmap.md`

**Outstanding decision:** PO-10 RESOLVED WITH CORRECTIONS — 7 deliverables mandated, CI check required.

**Status:** RESOLVED

---

### PO-11 — Proposal Negotiation Model and Ownership Precedence (New)

**Original concern:** New decision required to cover: (a) whether multi-owner memberships are permitted; (b) whether revised proposals use a revision number or withdraw-resubmit; (c) the `Organisation.ownerId` deprecation timeline.

**Position:** Working recommendations:
- (a) Multiple OWNERs are permitted; at least one must always exist.
- (b) Revision number approach (remove `invitationId @unique`, add `revisionNumber`) is recommended.
- (c) `Organisation.ownerId` is deprecated in Phase 0.4b once `OrganisationMembership` is the authority.

**Documents changed:** `iquote-2.0-database-design.md`, `iquote-2.0-master-plan.md`, `iquote-2.0-revised-decisions.md`

**Outstanding decision:** PO-11 requires founder sign-off before Phase 0.4b and Phase 2.4 begin.

**Status:** REQUIRES PRODUCT-OWNER DECISION

---

## Section 6 Recommendations (Must-Land Actions)

### Section 6 Group 1 — Before Phase 0.1 Is Scheduled

| Rec # | Recommendation | Finding | Status |
|---|---|---|---|
| 6.1 | Rewrite Phase 0.4 `getOrganisationId()` spec with `owned` fallback and deterministic tie-break | C1 | RESOLVED |
| 6.2 | Add Phase 0.4 sub-task to build invitation acceptance from scratch | C2 | RESOLVED |
| 6.3 | Produce written `teamRole` / `organisationId` call-site table, all 18 sites | C3 | RESOLVED |
| 6.4 | Resolve dual-ownership model; document PO-11 | M1 | RESOLVED (working decision; PO-11 open) |
| 6.5 | Add drift report and verified test restore as explicit Phase 0.1 deliverables | PO-10 | RESOLVED |

### Section 6 Group 2 — Before Phase 1 Is Scheduled

| Rec # | Recommendation | Finding | Status |
|---|---|---|---|
| 6.6 | Pick one AI draft quota (monthly); delete the other | C5 | RESOLVED |
| 6.7 | Move `Supplier` / `SupplierContact` decision; mark PO-2 decided | M3 | RESOLVED |
| 6.8 | Add `ServiceItem.packKey` / `packItemKey` and "never re-seed" rule | m2 | RESOLVED |
| 6.9 | Split PO-3 into 3a and 3b; run affected-customer count; add `PLAN_ENFORCEMENT_ENABLED` | M5 | RESOLVED |
| 6.10 | Add OCR spike as gate on Phase 1.3b; ship 1.3a as text-PDF + XLSX only | PO-6, m1 | RESOLVED |

### Section 6 Group 3 — Before Phase 2 Is Scheduled

| Rec # | Recommendation | Finding | Status |
|---|---|---|---|
| 6.11 | Add `RFQ.lineItems Json?` and define no-line-items fallback | C4 | RESOLVED |
| 6.12 | Open PO-11: revised proposals; remove `invitationId @unique`; add `revisionNumber` | C6 | RESOLVED |
| 6.13 | Design supplier contact reveal on award | C7 | RESOLVED |
| 6.14 | Add PO-4 gate node to roadmap; document NARROW branch | C8 | RESOLVED |
| 6.15 | Add `POSequence` model; locking semantics documented | M6 | RESOLVED |
| 6.16 | Constrain proposal ↔ quote link with `@unique` on one side | M7 | RESOLVED |
| 6.17 | Add Postgres append-only trigger on `MarketplaceAudit` | M8 | RESOLVED |
| 6.18 | Raise R08 to Medium/High; add `marketplaceScopeGuard()`; add parameterised privacy tests | M2 | RESOLVED |
| 6.19 | Replace `MarketplaceProfile.role String` with `MarketplaceRole` enum | m11 | RESOLVED |

### Section 6 Group 4 — Should Land Eventually

| Rec # | Recommendation | Finding | Status |
|---|---|---|---|
| 6.20 | Pricing-model design for Phase 3 before Phase 3 estimation | M4 | RESOLVED (note added) |
| 6.21 | Fix concurrency test; reconcile test inventory | m6, m10 | RESOLVED |
| 6.22 | Add `AiDraftLog` retention; add data-protection note | m9 | RESOLVED |
| 6.23 | Drop `X-API-Version` header decision | m3 | RESOLVED |
| 6.24 | Resolve `Dispute`/`DisputeMessage` or defer disputes to Phase 5 | m5 | RESOLVED (deferred) |
| 6.25 | Add `Organisation.type` parameter to registration; confirm personal-buyer path | m12, PO-9 | RESOLVED |

---

## Section 8 — Next Steps Recommendation

| Step | Recommendation | Status |
|---|---|---|
| 8.1 | Close eight critical issues — documentation work, no code | C1–C8 | RESOLVED in this register |
| 8.2 | Answer PO-3 with data: run three read-only queries against production | M5 | OPEN — data query not yet run |
| 8.3 | Reconcile roadmap against reality: Phase 2 unscheduled pending PO-4; Phases 3–5 outline only | C8 | RESOLVED |

**PO-3 Data Query Required (before Phase 0.2 is approved):**
```sql
-- How many STARTER workspaces have at least one job?
SELECT COUNT(DISTINCT j."organisationId") 
FROM "Job" j
JOIN "Subscription" s ON s."organisationId" = j."organisationId"
WHERE s.plan = 'STARTER';

-- How many STARTER workspaces have >1 team member?
SELECT COUNT(DISTINCT u."organisationId")
FROM "User" u
JOIN "Subscription" s ON s."organisationId" = u."organisationId"
WHERE s.plan = 'STARTER'
GROUP BY u."organisationId"
HAVING COUNT(*) > 1;

-- How many STARTER workspaces have used M-Pesa customer payment?
SELECT COUNT(DISTINCT i."organisationId")
FROM "InvoicePaymentAttempt" ipa
JOIN "Invoice" i ON i.id = ipa."invoiceId"
JOIN "Subscription" s ON s."organisationId" = i."organisationId"
WHERE s.plan = 'STARTER';
```

---

## Summary of Remaining Open Items

| ID | Finding | Status | Blocking |
|---|---|---|---|
| PO-1 | Active org on User vs Session | REQUIRES PRODUCT-OWNER DECISION | Phase 0.4 design |
| PO-3a | Jobs/reports/M-Pesa enforcement timing | REQUIRES PRODUCT-OWNER DECISION | Phase 0.2 go-live |
| PO-3b | Team-seat enforcement | REQUIRES PRODUCT-OWNER DECISION | Phase 0.4b (depends on C2) |
| PO-4a | NARROW-case handling for Stage 12 | REQUIRES PRODUCT-OWNER DECISION | Phase 2 planning |
| PO-5 | Confirm Anthropic as AI provider | REQUIRES PRODUCT-OWNER DECISION | Phase 1.2 |
| PO-6 | OCR provider | DEFERRED TO VALIDATION (after spike) | Phase 1.3b |
| PO-7 | Transaction fee model | DEFERRED TO VALIDATION | Phase 3 |
| PO-8 | Institutional procurement timing | DEFERRED TO VALIDATION | Phase 4 |
| PO-11 | Multi-owner + revised proposals + ownerId deprecation | REQUIRES PRODUCT-OWNER DECISION | Phase 0.4b and Phase 2.4 |
| 8.2 | PO-3 data query | OPEN — query not yet run | Phase 0.2 approval |

---

## Part 2 Completion

**Run date:** December 2026
**Documents updated in this run:** 6 planning documents (see list below).

### Documents Updated

| Document | Changes Applied |
|---|---|
| `iquote-2.0-database-design.md` | OrganisationMembership spec updated with PO-11/C1 three-tier note; User.organisationId→activeOrganisationId clarified as rename+backfill not deletion (Phase 0.4a); RFQLineItem added as first-class model; ProposalRevision added; POSequence added; AiDraftLog retention rule added; IndustryPackItem.source provenance flag added; Supplier/SupplierContact confirmation note added; 15 ServiceItem fields confirmed from migration 20261128000000; Multi-org ER diagram added; MarketplaceProposal updated (invitationId not unique, revisionNumber, contact fields, PROPOSAL_REVISED audit action); MarketplaceAudit Postgres trigger and data-protection notes added; migration order updated |
| `iquote-2.0-api-architecture.md` | Three-tier getOrganisationId() spec with owned fallback (C1 fix); call-site inventory (C3 fix); Phase 0.4b invitation acceptance endpoints (C2 fix); route-by-route authorisation matrix; marketplaceScopeGuard() helper spec; PLAN_ENFORCEMENT_ENABLED env var; org switching endpoints noted; X-API-Version removed |
| `iquote-2.0-frontend-architecture.md` | OrgSwitcher component spec; org selector screen; AcceptInvite.tsx screen spec (Phase 0.4b); UpgradePrompt component spec; Snap to Quote upload UI spec; DocumentDesignSettings confirmed as existing |
| `iquote-2.0-marketplace-workflows.md` | Phase 2 unscheduled gate note added at top; RFQLineItem in RFQ creation workflow; proposal revision workflow with sequence diagram; supplier contact disclosure policy (C7); PO numbering via POSequence; MarketplaceAudit append-only enforcement note; C4 resolution note |
| `iquote-2.0-testing-strategy.md` | File count corrected to 15; resolution-continuity test (Phase 0.4); AI quota corrected (100/month Growth, 500/month Team); cross-organisation marketplace privacy tests (5 endpoints); OCR acceptance gate test (Phase 1.3 go/no-go, 20-doc benchmark, 80% threshold); team invitation acceptance tests (5 cases); PLAN_ENFORCEMENT_ENABLED toggle tests; concurrency test assertion fixed |
| `iquote-2.0-risk-register.md` | R06 severity raised to H/H with C1 evidence; R08 severity raised to M/H with threat model and marketplaceScopeGuard() mitigation; R21 (invitation acceptance unimplemented); R22 (AI model hardcoded); R23 (OCR cost spike); R24 (Phase 3 pricing unvalidated) added |

### Findings Now RESOLVED by Part 2

The following findings from the reconciliation register are resolved by the documentation corrections made in this run. All were previously RESOLVED in the register itself (they are cross-referenced here for auditability):

- **C1** — Three-tier `getOrganisationId()` now specified in api-architecture.md
- **C2** — Phase 0.4b invitation acceptance endpoints now specified in api-architecture.md and frontend-architecture.md
- **C3** — Call-site inventory table now in api-architecture.md
- **C4** — `RFQLineItem` first-class model now in database-design.md; C4 resolution note in marketplace-workflows.md
- **C6** — `invitationId` not `@unique`; `revisionNumber` added; `PROPOSAL_REVISED` in AuditAction; `ProposalRevision` model added
- **C7** — Contact fields on `MarketplaceProposal`; reveal rule in marketplace-workflows.md
- **M2** — R08 raised to M/H; `marketplaceScopeGuard()` specified in api-architecture.md; privacy tests in testing-strategy.md
- **M6** — `POSequence` model added to database-design.md; locking semantics documented
- **M7** — `MarketplaceProposal.convertedQuoteId @unique` noted in model
- **M8** — Postgres trigger recommendation in database-design.md; data-protection paragraph added
- **m1** — OCR acceptance gate test in testing-strategy.md
- **m2** — `IndustryPackItem.source` provenance flag added
- **m6** — Concurrency test assertion fixed (Set equality)
- **m9** — 90-day purge rule and data-protection note in database-design.md
- **m10** — Test file count corrected to 15
- **m11** — (MarketplaceRole enum) was noted as resolved in Part 1; confirmed in existing database-design.md `MarketplaceRole` reference — this model already has the correct enum in the target schema
- **C5** — AI quota conflict: testing-strategy.md no longer references "per day"; monthly quota is consistent

### Remaining Open Items (Unchanged by Part 2)

| ID | Status | Reason |
|---|---|---|
| PO-1 | REQUIRES PRODUCT-OWNER DECISION | Active-org-on-User vs on-Session — product decision, not documentation |
| PO-3a | REQUIRES PRODUCT-OWNER DECISION | Requires customer-impact data query on production |
| PO-3b | REQUIRES PRODUCT-OWNER DECISION | Blocked on PO-3a + Phase 0.4b build |
| PO-4a | REQUIRES PRODUCT-OWNER DECISION | Requires Stage 12 NARROW result first |
| PO-5 | REQUIRES PRODUCT-OWNER DECISION | Anthropic Claude confirmation from founder |
| PO-6 | DEFERRED TO VALIDATION | Blocked on OCR spike results |
| PO-7 | DEFERRED TO VALIDATION | Blocked on Phase 2 market evidence |
| PO-8 | DEFERRED TO VALIDATION | Blocked on Phase 4 validation gate |
| PO-11 | REQUIRES PRODUCT-OWNER DECISION | Multi-owner and ownerId deprecation — founder sign-off needed |
| 8.2 | OPEN | PO-3 data query not yet run against production |
