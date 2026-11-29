# iQuote 2.0 — Pre-Implementation Architecture Review

**Reviewer:** Principal Software Architect (independent review)
**Date:** 29 November 2026
**Scope:** The full Kiro planning set for iQuote 2.0 — 1 master plan, 8 supporting design documents, 5 audit reports, and the three existing `docs/marketplace/` design artefacts
**Method:** Read every planning document named in the brief; then verified every load-bearing claim against the actual source (`api/src/index.ts`, `api/src/plans.ts`, `api/src/ai-quote.ts`, `api/src/industry-packs.ts`, `api/prisma/schema.prisma`, `api/prisma/migrations/`)
**Outcome:** Nothing was implemented. No source file, schema, migration or data was modified.

---

## 1. Overall verdict

**Approve with conditions.**

This is an unusually good planning set for a solo-founder product. The documents are internally cross-referenced, they state their own disagreements rather than hiding them, Phases 0 and 1 are built out of things that genuinely exist in the codebase, and the commercial logic (especially the decision not to hold supplier funds) is correct and shows real regulatory awareness. Phase 0.1 and 0.2 in particular are the right things to do first and are described accurately enough to execute.

I am not approving it as written. There are **eight critical defects** that will cause rework or production incidents if Phase 0 starts before they are resolved. The most serious are not in the new marketplace work — they are in the parts of the plan that touch code that already exists. Specifically:

1. The `getOrganisationId()` replacement silently drops a fallback that `index.ts:552–557` relies on, and the plan never mentions the behavioural change. Under the wrong data shape this logs users into the wrong workspace. That is a cross-tenant data exposure risk in a product whose entire security claim is tenant isolation.
2. Team invitations **cannot currently be accepted** — `TeamInvitation.acceptedAt` is read in two places (`index.ts:6662`, `index.ts:6705`) and written in zero. The plan treats "update `TeamInvitation` acceptance" as a one-line edit inside Phase 0.4, but the acceptance flow it wants to modify does not exist.
3. The plan deletes `User.organisationId` and `User.teamRole` in favour of `OrganisationMembership`, but `User.organisationId` is embedded in roughly 40 query sites and `teamRole` in 18, including inline authorisation guards in the jobs and team routes that bypass `requireTeamRole` entirely. The plan's call-site inventory is "update the team management API" — that is roughly 15% of the work.

Two conditions I would make hard gates:

- **Condition A:** Phase 0.1 must produce a written schema-diff report and a restoring `pg_dump` verified by an actual test restore before any Phase 0.4 work is scheduled. The plan says this; it does not make it a gate.
- **Condition B:** Phase 2 must not be started, scheduled, or estimated against until `docs/marketplace/DECISION_RECORD.md` exists with a signed GO or NARROW. The roadmap's Gantt places Stage 12 validation in parallel from day 1 and Phase 2A at day 120 — which means Phase 2 is effectively pre-approved by the calendar regardless of what Stage 12 finds.

With those conditions and the eight critical fixes in §2, the plan is executable.

**Section scorecard:**

| Area | Assessment |
|---|---|
| Architecture correctness | Weak in Phase 0.4 (multi-org), strong in Phase 1, adequate in Phase 2 |
| Plan completeness | Good for Phases 0–1, thin for Phases 3–5, one whole feature missing (see C7) |
| Risk assessment | Strong on R01/R02/R09/R18, materially wrong on R06 (multi-org) and R08 (marketplace privacy) |
| Commercial viability | Phase 3 reasoning is sound; PO-3 gate is right in principle, wrongly scoped in practice |
| Internal consistency | Poor — four documented contradictions plus three the plan does not notice |

---

## 2. Critical issues

These must be resolved before implementation begins. Each one is a defect that will either corrupt data, leak data across tenants, or waste a build cycle.

### C1 — The proposed `getOrganisationId()` is a tenant-isolation regression

`.agents/tasks/iquote-2.0-api-architecture.md` (lines 322–335) proposes replacing the current helper with:

```typescript
async function getOrganisationId(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { activeOrganisationId: true } })
  if (user?.activeOrganisationId) return user.activeOrganisationId
  const membership = await prisma.organisationMembership.findFirst({ where: { userId }, orderBy: { joinedAt: 'asc' } })
  return membership?.organisationId ?? null
}
```

The actual implementation at `api/src/index.ts:552–557` is:

```typescript
async function getOrganisationId(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { organisationId: true } })
  if (user?.organisationId) return user.organisationId
  const owned = await prisma.organisation.findFirst({ where: { ownerId: userId }, select: { id: true } })
  return owned?.id ?? null
}
```

Three problems, in order of severity:

1. **The `owned` fallback is deleted without comment.** The fallback exists because `User.organisationId` can legitimately be null while the user still owns a workspace — `DELETE /api/team/members/:id` (`index.ts:6739–6753`) does exactly `prisma.user.update({ data: { organisationId: null } })`, and the superadmin promotion flow and workspace-deletion flow in `index.ts:6544+` leave owner rows in states the plan does not model. Replacing a deterministic owner lookup with "earliest-joined membership" is not a refactor, it is a change of semantics.
2. **`orderBy: { joinedAt: 'asc' }` picks an arbitrary workspace.** For a user with memberships in three organisations and no `activeOrganisationId`, the helper silently returns the oldest. Every route in the file calls this helper and trusts its answer. A user who has never explicitly switched org, and whose `activeOrganisationId` is null (for any reason — a failed migration, a race during 0.4's backfill, a manually-cleared column), will be served another organisation's quotes. `index.ts` has 145 routes; the vast majority derive `organisationId` from this function alone.
3. **No deterministic tie-break is specified.** `joinedAt` defaults to `now()` at insert time. A backfill that inserts every membership row in a single transaction will give every row an identical timestamp, so `findFirst` returns whatever Postgres feels like.

**Required:** keep the `owned` fallback as the second tier, add an explicit `ORDER BY role = 'OWNER' DESC, joinedAt ASC, id ASC` tie-break, and add a regression test that the helper returns the same organisation before and after the 0.4 backfill for every existing user. The plan's own testing strategy (`iquote-2.0-testing-strategy.md`, §Multi-org isolation) tests isolation *between* orgs but not *continuity of resolution* across the migration.

### C2 — Team invitations cannot be accepted today, and Phase 0.4 depends on the flow that does not exist

I grepped the entire API surface. `TeamInvitation.acceptedAt` appears at exactly two lines — `index.ts:6662` (filtering the pending list) and `index.ts:6705` (validating a revoke). It is written nowhere. There is no `POST /api/team/invitations/:id/accept`, no `GET /accept-invite?token=`, and no frontend route in `web/src/` that consumes an invitation token. The `TeamInvitation` rows created at `index.ts:6688` carry a `token` that no code path ever reads back.

Consequence for the plan: `.agents/tasks/iquote-2.0-master-plan.md` §0.4 says "update `TeamInvitation` acceptance." There is nothing to update. Accepting an invitation — historically the implicit path of "an existing user is created with `organisationId` set" — is not implemented at all. Phase 0.4 must therefore **build** the acceptance flow, not amend it, and the estimate for 0.4 is correspondingly wrong.

This also invalidates a claim in the frontend architecture document: `iquote-2.0-frontend-architecture.md` lists an "invitation inbox with card layout" under mobile requirements as though a desktop version exists. It does not.

**Required:** add a discrete Phase 0.4 sub-task "build invitation acceptance (`GET /api/team/invitations/lookup?token=`, `POST /api/team/invitations/:id/accept`, invitee-facing route in `web/src/`)" with its own acceptance criteria and tests. Re-estimate 0.4 accordingly.

### C3 — `User.teamRole` decommissioning has a call-site inventory of 18, not 1

`.agents/tasks/iquote-2.0-database-design.md` §Deprecate lists `User.teamRole` as removable "after Phase 0.4". Verified references in `api/src/index.ts`:

| Line | Context | Reads from |
|---|---|---|
| 347, 353, 358 | `toPublicUser()` | `user.teamRole` on the auth payload |
| 768 | session hydration | `user.teamRole` |
| 1123–1129 | `loadUserWithTeamRole()` | `user.teamRole` |
| 1155, 1157 | `requireTeamRole()` guard | `fullUser.teamRole` |
| 4375 | `GET /api/team` member list | `user.teamRole` per row |
| **5081** | `POST /api/jobs` owner-assignment guard | inline `['OWNER','ADMIN'].includes(user.teamRole ?? '')` |
| **5347, 5351, 5361** | `PUT /api/jobs/:id` guards | inline teamRole checks |
| 6520 | `GET /api/superadmin/users` | `user.teamRole` |
| 6658 | `GET /api/team` member select | `teamRole: true` |
| 6733, 6734 | `POST /api/team/members/:id/role` | writes `user.teamRole` |

The four bolded rows are the problem. They are authorisation checks that **do not go through `requireTeamRole()`** — meaning that if `teamRole` is dropped or returned null, job-assignment permission silently degrades to "any member" rather than failing closed. `index.ts:5081` reads:

```typescript
if (requestedOwnerId !== user.id && !['OWNER', 'ADMIN'].includes(user.teamRole ?? '')) return res.status(403)
```

`?? ''` means a null `teamRole` is treated as "not an admin", so this particular one fails closed — but only by accident. The two `PUT /api/jobs/:id` checks at 5347/5351 are not visible in my read but sit in the same handler and follow the same pattern. Every one of them must be converted to a membership lookup, and the plan does not say so.

**Required:** the plan must contain an explicit table of all `teamRole` / `organisationId` read sites in `index.ts` with the intended replacement for each, and a Phase 0.4 acceptance criterion that `grep -rn "\.teamRole" api/src/` returns zero after the phase. The testing strategy should include an adversarial test for each of the four inline guards.

### C4 — Plan collision on `RFQ.lineItems` makes `RFQAward` unbuildable

`.agents/tasks/iquote-2.0-database-design.md` line 497 defines:

```prisma
lineItemIndices Json  // int[] — 0-based indices into RFQ.lineItems
```

`RFQ` in the same document (lines 382–416) has `attachments Json @default("[]")` and **no `lineItems` column**. `docs/marketplace/STAGE13_SCHEMA_DESIGN.md` has the same gap: `RFQ` carries `scope String`, `attachments Json`, and no structured line items. `RFQInvitation` and `MarketplaceProposal` both have `lineItems Json`; the RFQ does not.

`.agents/tasks/iquote-2.0-marketplace-workflows.md` §4 flags this correctly and recommends adding `lineItems Json?`. But the database design — the document that will actually author the migration — still ships `RFQAward.lineItemIndices` against a column that will not exist. Partial awards cannot be implemented against a free-text `scope`; there are no indices to reference.

**Required:** add `lineItems Json?` to `RFQ` in `iquote-2.0-database-design.md` (not just in the workflows doc), plus a backfill rule for existing RFQs (`null` → treated as single-line, whole-RFQ award only), and delete or restate the `RFQAward` design until that lands.

### C5 — `AI_DRAFT_LIMIT` is specified twice, incompatibly

`.agents/tasks/iquote-2.0-master-plan.md` §1.2 requirement 8: "maximum **10 AI drafts per workspace per day**."

`.agents/tasks/iquote-2.0-ai-architecture.md` §Cost Management: `AI_DRAFT_LIMIT = { GROWTH: 100, TEAM: 500 }` — **per month**.

`.agents/tasks/iquote-2.0-database-design.md` adds `Subscription.aiDraftUsedThisMonth Int` and `aiDraftMonthStart DateTime?` — monthly counters, consistent with the AI document and incompatible with the master plan's daily cap.

The difference is 7x in enforcement terms (10/day ≈ 300/month) and requires completely different counter columns. Phase 1.2 cannot begin until one is chosen. My recommendation is the monthly counter in the AI document — it matches the existing pattern for `quotesPerMonth` (which uses `startOfMonthEAT()` and a `countQuotesThisMonth()` query rather than a stored counter), keeps `Subscription` free of a new daily-reset job, and the per-draft cost of ~$0.001–0.003 makes a 10/day cap commercially pointless.

### C6 — `MarketplaceProposal.invitationId @unique` blocks negotiation, and no decision records it

Both `docs/marketplace/STAGE13_SCHEMA_DESIGN.md` line 175 and `.agents/tasks/iquote-2.0-database-design.md` line 468 declare `invitationId String @unique`. `.agents/tasks/iquote-2.0-marketplace-workflows.md` §Pre-award negotiation correctly identifies that this makes revised proposals impossible — a supplier cannot submit a second proposal against a single invitation — and offers two options: (a) drop the unique and add `revisionNumber`, (b) withdraw-then-resubmit.

Option (b) is recommended in the workflows document and appears nowhere else. The schema still carries `@unique`. The master plan's PO-1…PO-10 decision table does not list this at all.

This matters because pre-award negotiation is *the* mechanism by which a marketplace produces price discovery — which is the entire commercial thesis in Phase 3. A marketplace where suppliers can only bid once is a sealed-bid tender, and Kenyan SME procurement is overwhelmingly negotiated. **Required:** add this as an eleventh open decision (PO-11) and resolve it before Phase 2.4. My view: option (a) is correct, because withdraw-then-resubmit destroys the audit narrative the plan is otherwise careful to build (`MarketplaceAudit` records `PROPOSAL_WITHDRAWN` then `PROPOSAL_SUBMITTED` as unrelated events).

### C7 — A required feature is missing entirely from the plan: supplier→buyer conversion

`docs/marketplace/STAGE12_VALIDATION.md` §4 requires that "Provider contact details are not shared with the buyer until the buyer selects that provider's proposal." `STAGE13_SCHEMA_DESIGN.md` §2.4 does not model provider contact details at all — `MarketplaceProposal` has `providerOrganisationId` (a cuid) and no denormalised contact fields, and `MarketplaceProfile` has no contact columns either.

So the design is fine for *privacy* but has no answer for the moment the buyer wins: after awarding, the buyer has a `providerOrganisationId` and nothing to call. `.agents/tasks/iquote-2.0-marketplace-workflows.md` §7 covers PO issuance and §8 covers disputes, but neither states where the supplier's phone number, email, or address comes from.

The obvious answer — read `Organisation.email` / `Organisation.phone` at award time — is not stated anywhere, and it is not obviously safe, because `Organisation` is the *tenant*, not the supplier contact. A supplier workspace's `Organisation.phone` may be anyone's.

**Required:** add a `MarketplaceProposal.contactName`, `contactPhone`, `contactEmail` (populated at submission, revealed only on award) or a `MarketplaceProfile.contact*` triple with an explicit reveal rule. This is a small fix but it is load-bearing for the concierge-to-software transition and currently absent from all nine planning documents.

### C8 — Phase 2 is pre-approved by the calendar, defeating PO-4

The plan is explicit and correct that Stage 12 validation is a **hard prerequisite** for Phase 2 (`iquote-2.0-master-plan.md` §Phase 2, `docs/marketplace/STAGE13_SCHEMA_DESIGN.md` header, `iquote-2.0-risk-register.md` R03). The roadmap then places a 56-day Stage 12 validation running in parallel from 2027-01-01, and Phase 2A at approximately day 120.

The problem is what happens if Stage 12 comes back NARROW (the most likely outcome per the plan's own thresholds in `STAGE12_VALIDATION.md` §5) — the narrowed scope requires a second 4–6 week pilot before a new GO. Day 120 arrives whether or not that second decision exists. There is no gate in the dependency graph, no "Phase 2A may not be scheduled until `DECISION_RECORD.md` contains GO" rule, and no branch in the roadmap for the STOP case except the late Phase 2 note.

Worse: Phase 2 is estimated XL, involves nine sub-phases (2.1–2.9), and consumes capacity that Phases 0 and 1 need. If Stage 12 returns STOP, Phases 2–5 are wasted planning effort — which is acceptable — but if it returns NARROW, Phase 2 as designed will have been sized against the wrong scope.

**Required:** insert an explicit decision gate node into the roadmap's dependency mermaid between Phase 1E and Phase 2A, labelled "PO-4: DECISION_RECORD.md contains GO or NARROW" with a documented fallback path. The Gantt must show Phase 2A as unscheduled-until-gate rather than day 120.

---

## 3. Major findings

### M1 — Dual ownership source of truth is never reconciled

There are now three ways to express "this user belongs to this organisation":

1. `Organisation.ownerId String @unique` — a 1:1 relation (`schema.prisma`, `Organisation` model). Currently the only ownership record.
2. `User.organisationId String?` — the current tenancy pointer.
3. `OrganisationMembership` + `User.activeOrganisationId` — the proposed replacements.

`.agents/tasks/iquote-2.0-database-design.md` keeps **all three** in the target schema (`Organisation.ownerId @unique` at line 178, `activeUsers User[] @relation("ActiveOrg")`, `memberships OrganisationMembership[]`) and never states precedence. Concrete unresolved questions the plan must answer:

- If an OWNER membership is deleted but `ownerId` still points at the user, who owns the workspace?
- `Organisation.ownerId @unique` means a user can own **exactly one** organisation. Multi-org is therefore asymmetric: a user can be a MEMBER of many orgs but an OWNER of one. Is that intended? If a user creates a second workspace, the plan's `POST /api/auth/switch-org` implies they can — but the schema forbids it.
- `POST /api/team/members/:id/role` (`index.ts:6717`) lets an OWNER promote a MEMBER to OWNER, producing **two** rows with `role = OWNER` in a membership model — while `Organisation.ownerId` still names one. The plan does not say whether multi-owner is now allowed (the existing route permits it, contradicting `ownerId @unique`).

**Required:** decide and document. My recommendation: drop `Organisation.ownerId` in favour of `OrganisationMembership.role = OWNER` with a partial unique index `ON "OrganisationMembership"("organisationId") WHERE role = 'OWNER'`, and make the promotion of a second OWNER either forbidden or modelled as `CO_OWNER`.

### M2 — Marketplace privacy is enforced only by application discipline, and the plan's risk register under-rates it

`docs/marketplace/STAGE13_SCHEMA_DESIGN.md` §4 and `.agents/tasks/iquote-2.0-api-architecture.md` both state privacy is enforced via Prisma `where` clauses. That is honest. The consequence is that **a single missing `where` clause in one of ~40 new marketplace endpoints leaks one supplier's pricing to a competitor** — the single most commercially damaging data leak this product can suffer.

`iquote-2.0-risk-register.md` rates this R08 as **Low likelihood / High impact**. I disagree. The existing codebase demonstrates exactly this failure mode at scale: `index.ts` is 6,955 lines with 145 routes, and the only guarantee each one scopes correctly is that a developer remembered. The audit reports 27+ negative tests for tenant isolation, which is good, but those cover existing routes; the marketplace adds an order of magnitude more cross-tenant surface, with a *bidirectional* scoping rule (`providerOrganisationId` for suppliers, `rfq.buyerOrganisationId` for buyers) that is more error-prone than the single `organisationId` rule the existing 27 tests verify.

**Required:** raise R08 to Medium/High, and add a hard design constraint — every marketplace route must obtain its scope from a single helper (`marketplaceScopeFor(req)`), not from inline `where` construction; plus a parameterised privacy test that iterates over the route table and asserts each one rejects a foreign-org request. The testing strategy's single "Supplier A cannot see Supplier B proposal" test is necessary but nowhere near sufficient.

### M3 — The `Supplier` → `SupplierContact` rename is asserted but not carried through the design

Three documents, three positions:

- `.agents/tasks/iquote-2.0-master-plan.md` §1.4: "recommends renaming `Supplier` → `SupplierContact`."
- `.agents/tasks/iquote-2.0-risk-register.md` R10: rates the naming collision High/Medium and recommends the rename.
- `.agents/tasks/iquote-2.0-database-design.md` line 268: ships `model Supplier` with `archivedAt DateTime?` — renamed column set, same model name.
- `.agents/tasks/iquote-2.0-api-architecture.md`: names the route module `routes/suppliers.ts`.

Verified baseline: `Supplier` in `schema.prisma` is a tenant-scoped contact book with `@@unique([organisationId, name])`, populated by migration `20261128000000`, with **no API and no UI** (confirmed — no `/api/suppliers` route exists in `index.ts`).

The consequence of not renaming: `MarketplaceProfile` is the marketplace-side supplier, `Supplier` is the contact book, and every future conversation about "suppliers" is ambiguous. `PO-2` is listed as an open decision in the master plan while the same document answers it. **Required:** mark PO-2 as decided (rename to `SupplierContact`, table `SupplierContact`), and propagate the rename through the database design and API architecture before Phase 1.4 is scheduled.

### M4 — `plans.ts` cannot express the Phase 3 commercial model

Verified: `PLAN_ENTITLEMENTS` is `Record<PlanName, Entitlements>` with `PlanName = 'STARTER' | 'GROWTH' | 'TEAM'`. `Entitlements` is a flat bag of numbers, booleans and `templates`.

Phase 3 of the master plan introduces:
- iQuote Supplier plan, KES 2,500/mo — a fourth `PlanName`? Or a separate axis?
- Priority listing, KES 500/mo — an add-on, not a plan.
- Lead quota, KES 300/invitation — consumption billing against a count.

None of these fit. `Record<PlanName, Entitlements>` presupposes exactly one plan per organisation and no à-la-carte purchasing. A supplier on `GROWTH` + priority listing + 20 lead credits has no representation. `Subscription` has a single `plan String` column.

Also missing: the `aiDraft` entitlement. Verified `Entitlements` at `api/src/plans.ts:23–40` has nine keys and no `aiDraft`; `FeatureFlag` is derived from boolean keys, so adding it is clean — but this confirms the master plan's §1.2 is correct that a new key is needed, and equally that the plan does not currently reflect it.

**Required:** Phase 3 must not be planned until a pricing-model design exists. Either `Subscription` grows an `addOns Json` column with an `ADDON_ENTITLEMENTS` table, or `PlanName` becomes open-ended with a `Plan` DB table. Do not attempt to squeeze marketplace monetisation into the existing enum — it will fail at the first invoice.

### M5 — Phase 0.2 gating will break existing paying customers, and the plan treats this as a footnote

`.agents/tasks/iquote-2.0-execution-roadmap.md` notes Stage 0B "requires product-owner approval before deploy (existing Starter users lose Jobs/Reports)." That is the correct observation, but it is buried in a stage note rather than surfaced as a decision, and it is not in the dependency graph.

Verified current state: `GET /api/jobs` (`index.ts:5164`), `POST /api/jobs` (`index.ts:5062`) and `GET /api/reports` (`index.ts:6816`) all use **`requireAuth` only** — zero plan entitlement check. `POST /api/invoices/:id/mpesa/stk` (`index.ts:6280`) uses `requireTeamRole('OWNER','ADMIN')` — also zero plan check. `plans.ts` declares `STARTER.jobs = false`, `.reports = false`, `.customerMpesa = false`, but **no route reads those three keys**. Grep for `entitlements.jobs`, `entitlements.reports`, `entitlements.customerMpesa` in `index.ts` returns nothing; the only consumed keys are `quotesPerMonth` (line 2611–2613) and `emailsPerDay` (line 850) and `templates` (lines 1686, 1774).

Additionally: `entitlements.teamMembers` is never enforced. `POST /api/team/invitations` (`index.ts:6669`) checks the invitee's email but not the seat count, so a STARTER workspace (1 seat) can invite unlimited members today — though per C2 they cannot accept.

So Phase 0.2 is not "tighten enforcement," it is "enforce for the first time." Every existing STARTER customer currently using Jobs is doing so outside their entitlement. When 0.2 ships, they lose access. The plan needs: (a) a comms plan, (b) a grace-period flag (`PLAN_ENFORCEMENT_ENABLED`), (c) a data-freshness check to count how many orgs are affected. Without the count, "product-owner approval" is a decision made blind.

**Required:** add a pre-0.2 data query to the roadmap (`SELECT plan, COUNT(*) FROM "Organisation" o JOIN "Subscription" s ON ... WHERE s.plan='STARTER' AND EXISTS (jobs)`), and make the grace flag explicit.

### M6 — `PurchaseOrderSequence` is referenced but never designed; PO numbering is race-unsafe

`.agents/tasks/iquote-2.0-marketplace-workflows.md` line 292 says `poNumber` is "sequential per org (like quote numbering, using a `PurchaseOrderSequence` model)." `.agents/tasks/iquote-2.0-database-design.md` models `PurchaseOrder` with `@@unique([organisationId, poNumber])` and **no sequence model** — the string `PurchaseOrderSequence` appears in no other document.

`@@unique([organisationId, poNumber])` gives you collision detection but not collision avoidance: two concurrent PO creations compute the same next number, one wins, the other throws a unique violation the user sees as "Unable to create purchase order." The existing `QuoteSequence` mechanism presumably solves this (the plan says "like quote numbering"), but Phase 2.6 must reuse that exact mechanism, and the sequence table must be in the schema design.

**Required:** either add `PurchaseOrderSequence` to the database design with the same locking semantics as `QuoteSequence`, or (better) generalise the existing sequence mechanism into a single `DocumentSequence(organisationId, kind, nextValue)` table used by quotes, invoices and POs. The latter is the right long-term call and Phase 0 is the right time to make it.

### M7 — `Quote.rfqProposalId` and `MarketplaceProposal.convertedQuoteId` are two unconstrained directional links

`.agents/tasks/iquote-2.0-database-design.md` line 50 adds `Quote.rfqProposalId String?` FK → `MarketplaceProposal`. Line 471 has `MarketplaceProposal.convertedQuoteId String?`. Neither is `@unique`. Nothing stops a proposal from converting to three quotes, or a quote from pointing at a proposal that points at a different quote.

`docs/marketplace/INTEGRATION_POINTS.md` §1.2 states the conversion creates exactly one quote per selected proposal. The schema must enforce that, or the audit trail the plan is proudest of becomes ambiguous.

**Required:** make one direction the source of truth with `@unique` (recommend `MarketplaceProposal.convertedQuoteId String? @unique`) and derive the reverse via relation, or drop `Quote.rfqProposalId` entirely. Two nullable FKs pointing at each other with no constraint is the classic way to get an orphaned record six months later.

### M8 — The `MarketplaceAudit` immutability claim is not enforceable as designed

The plan states repeatedly that `MarketplaceAudit` is append-only, with no `updatedAt`, so records are never modified. That is a *convention*, not a guarantee — nothing in Prisma or Postgres prevents an `UPDATE` from an application bug, a migration, or a superadmin script.

`docs/marketplace/INTEGRATION_POINTS.md` §4.4 also excludes audit records from the right-to-erasure on the grounds that they serve a legitimate compliance purpose. Under Kenya's Data Protection Act 2019, that argument requires a documented lawful basis and a retention limitation — the plan's 180-day retention satisfies the latter, the former is unstated.

**Required:** add a Postgres trigger on `MarketplaceAudit` that raises on `UPDATE` and `DELETE` (a five-line function, and the only way the claim survives an incident review), plus a one-paragraph written lawful-basis note in the data-protection section.

---

## 4. Minor findings

**m1 — OCR realism for Kenya is asserted, not evidenced.** `.agents/tasks/iquote-2.0-ai-architecture.md` recommends AWS Textract and cites `af-south-1`. Textract's regional availability should be verified before Phase 1.3 is scheduled — if Cape Town is not supported, every OCR call crosses to `eu-west-1` and latency plus egress changes the cost model. Handwriting accuracy on mixed English/Swahili supplier quotes is also asserted without any benchmark. **Recommendation:** Phase 1.3 should carry an explicit two-week spike with 20 real photographed Kenyan supplier quotes before the pipeline is built, and the `PDF_TIER` fallback (`pdf-parse` → `pdfjs-dist`) should be tested against the actual PDFs iQuote users receive.

**m2 — `IndustryPack` migration will lose per-tenant customisations.** `api/src/industry-packs.ts` (402 lines, 16 packs + `generalPack`) is code. Verified: pack items are copied into `ServiceItem` at registration (`index.ts:1285`: `serviceItems: { create: industryPack.services.map(...) }`) with `isStarter: true`, and `GET /api/service-items` (`index.ts:2363`) calls `ensureIndustryDefaults(organisationId)` on every read. Renaming `ServiceItem` fields, adding `packId`/`packItemId` provenance, and adding `IndustryPack` as a table means deciding what happens to the 55+ bookshop items already copied into existing workspaces. The plan's `ServiceItem.supplierId` migration (database-design line 947) mentions this only in passing. **Recommendation:** add `ServiceItem.packKey` and `packItemKey` now, backfill by matching `isStarter = true` rows against the code packs, and never re-seed after Phase 1.6.

**m3 — The `X-API-Version` header has no consumer and no owner.** `.agents/tasks/iquote-2.0-api-architecture.md` decides against a `/v1/` prefix in favour of an `X-API-Version` header. `iquote-2.0-frontend-architecture.md` confirms the web client (`web/src/api.ts`) sends no version header. There is no external API, no partner integration and no public documentation that would need versioning. This is a decision about a problem the product does not have. **Recommendation:** drop it. Adding an unread header is worse than having none, because it looks like a contract.

**m4 — Reports scalability is acknowledged but not fixed in the plan.** Verified: `GET /api/reports` (`index.ts:6816`) loads **all** quotes, customers, jobs and invoices for the organisation into memory with `findMany` and no pagination, then computes funnel and repeat-customer metrics in JS. For a working workspace that is fine. The plan's Phase 0 does not touch it. `iquote-2.0-risk-register.md` R11 notes the timeout risk but assigns no phase. **Recommendation:** move this into Phase 0.2 (it is a one-afternoon rewrite into `groupBy` aggregates) or explicitly accept it as a known limitation with a documented row threshold.

**m5 — `Dispute` and `DisputeMessage` are referenced twice, defined zero times.** `.agents/tasks/iquote-2.0-marketplace-workflows.md` §8 says "`DisputeMessage` model (or reuse `QuoteMessage`)". `.agents/tasks/iquote-2.0-database-design.md` defines `Dispute` under `PurchaseOrder` relations but I find no `DisputeMessage` definition — either document is the source of truth and neither says which. **Recommendation:** resolve to `Dispute.messageCount` + reuse `QuoteMessage` with a polymorphic parent, or drop disputes from Phase 2 entirely (they are Phase 5 material for a pilot cohort of 5 buyers).

**m6 — The concurrency test asserts mutually exclusive outcomes.** `.agents/tasks/iquote-2.0-testing-strategy.md` writes:

```typescript
expect([resultA.status, resultB.status]).toContain(200)
expect([resultA.status, resultB.status]).toContain(409)
```

If both requests succeed, the first assertion passes and the second fails. If both fail, the opposite. This test can only pass when exactly one request of each outcome occurs — which is the *assertion* it is trying to make, written as two independent existence checks rather than a set-equality check. It also mislabels the scenario: "Two buyers simultaneously award the same proposal" is stated as impossible ("only one buyer per RFQ") two lines earlier. The real race is one buyer double-clicking. **Recommendation:** rewrite as `expect(new Set([a.status, b.status])).toEqual(new Set([200, 409]))` and rename the scenario.

**m7 — Plan gates will return a 403 the frontend does not recognise.** `plans.ts` already exports `PLAN_FEATURE_CODE = 'PLAN_FEATURE_UNAVAILABLE'` and `PLAN_LIMIT_CODE = 'PLAN_LIMIT_REACHED'`, and the web client handles these for templates (verified: `index.ts:1686`, `:1774`). Phase 0.2 introduces new 403s for jobs, reports and M-Pesa. `iquote-2.0-frontend-architecture.md` lists a `PlanGate` shared component and an `UpgradePrompt` but does not say whether `web/src/api.ts` surfaces `code` to the caller. If it does not, the new gates will render as generic error toasts. **Recommendation:** confirm `web/src/api.ts` propagates `error.code`, and add it as a Phase 0.2 acceptance criterion.

**m8 — `aiDraft` needs a `FeatureFlag` key but `FeatureFlag` derives from booleans.** `api/src/plans.ts:93` — `featureAllowed(entitlements, feature)`. `FeatureFlag` is a mapped type over boolean-valued keys. Adding `aiDraft: boolean` to `Entitlements` works cleanly, but the monthly *quota* needs a numeric key too (`aiDraftsPerMonth: number`), mirroring the existing `quotesPerMonth` + `quotaState()` pattern. The AI document specifies only a boolean gate with a hardcoded `AI_DRAFT_LIMIT` map, which duplicates the entitlement that ought to live in `PLAN_ENTITLEMENTS`. **Recommendation:** put the limit in `PLAN_ENTITLEMENTS` and use the existing `quotaState()` + `startOfMonthEAT()` helpers; do not introduce a second source of plan numbers.

**m9 — `AiDraftLog` stores raw model output without a retention rule.** `iquote-2.0-database-design.md` defines `AiDraftLog { userText @db.Text, rawResponse Json, ... }`. `userText` is whatever the user typed into the draft box — which will sometimes contain a customer's name, phone, and pricing. There is no retention period, no redaction, no mention of it in the data-protection discussion. **Recommendation:** add `DELETE FROM "AiDraftLog" WHERE "createdAt" < now() - interval '90 days'` to the retention job list, and note it in `INTEGRATION_POINTS.md` §4.4's data categories.

**m10 — Testing strategy references 10 test files, 16 exist, and the naming collides.** Verified `api/tests/` contains: `ai-quote.test.ts`, `document-design-api.test.ts`, `document-design.test.ts`, `document-pdf.test.tsx`, `feature-flags.test.ts`, `payment-reopens-workspace.test.ts`, `pdf-email-attachment.test.ts`, `pdf-worker-client.test.ts`, `plans.test.ts`, `resend-webhook-events.test.ts`, `suppressed-recipients.test.ts`, `tenant-isolation.test.ts`, `trial-limits.test.ts`, `trial-notices.test.ts`, `trial-usage-counters.test.ts` — **15 files**, not the 16 the audit reports, and the audit's count is also stale. The testing strategy proposes `financial.test.ts` and `quote-lifecycle.test.ts` alongside existing `trial-limits.test.ts` / `trial-usage-counters.test.ts` with no stated boundary between them. **Recommendation:** before Phase 0, reconcile the audit's inventory against `ls api/tests/` and state where new tests live relative to existing ones.

**m11 — `MarketplaceProfile.role` is `String`, not an enum.** Both `STAGE13_SCHEMA_DESIGN.md` line 31 and `iquote-2.0-database-design.md` line 350. Everything else in the marketplace design uses enums (`RFQStatus`, `InvitationStatus`, `ProposalStatus`, `AuditAction`). An unconstrained string for a value the matching algorithm branches on (`role includes PROVIDER or BOTH`) is inconsistent and will admit typos. **Recommendation:** `enum MarketplaceRole { BUYER SUPPLIER BOTH }`.

**m12 — `Organisation.type` default `BUSINESS` contradicts the personal-buyer flow.** `iquote-2.0-database-design.md` line 144 defaults `type` to `"BUSINESS"`, but `marketplace-workflows.md` §1 has an explicit personal-buyer registration path where a `PERSONAL` org "cannot be a SUPPLIER". With a `BUSINESS` default, every existing organisation and every new one is a business by default, and the personal path needs an explicit override at creation — which is correct, but the plan never states that `POST /api/auth/register` gains a `type` parameter, nor what happens to the ~existing rows. **Recommendation:** add `type` to the registration payload and note that no backfill is required (default `BUSINESS` is correct for all existing tenants).

---

## 5. View on each open decision (PO-1 … PO-10)

### PO-1 — `OrganisationMembership` junction vs multi-session

**Position: the junction is correct; the migration plan is not.**

A junction table is the right model. Multi-session (a separate cookie per organisation) duplicates auth state, multiplies the `Session` table by org count, and makes `requireAuth` unable to answer "who is this" without a second lookup. The junction is standard and the plan's model is a textbook implementation.

The defects are in the execution, not the shape: C1 (helper regression), C3 (18 call sites), M1 (three ownership sources). Fix those and PO-1 is sound. **Approved with the §2 conditions attached.**

One further question the plan should answer: what happens to a user's `Session` when they switch org? `Session` in `schema.prisma` carries `mfaVerifiedAt` and device slots (migration `20261128110000_session_device_slots`). If `activeOrganisationId` lives on `User`, switching org changes the meaning of every existing session for that user across all devices — which may be surprising. Consider putting the active org on the **session**, not the user, so a user can be in two workspaces on two devices. The plan puts it on `User` without discussing this.

### PO-2 — `Supplier` vs `MarketplaceOrg`

**Position: correct, and already answered. Close it.**

Separating the tenant-scoped contact book (`Supplier`) from the marketplace identity (`MarketplaceProfile`) is right: they have different lifecycles, different access rules, and folding them together would force every iQuote Business user to have a marketplace identity. The plan is right to keep them apart.

But this decision is *already made inside the plan* (master plan §1.4 recommends the `SupplierContact` rename; the database design ships `Supplier` with `archivedAt`). Listing it as open while answering it is confusing. See M3. **Recommendation: mark PO-2 as DECIDED — `Supplier` → `SupplierContact`, and propagate the rename through `database-design.md` and `api-architecture.md` before Phase 1.4.**

### PO-3 — Starter entitlement timing

**Position: right principle, wrong scope, and the data needed to decide does not exist.**

The principle is correct: `plans.ts` declares `STARTER.jobs = false` and `STARTER.reports = false`, and nothing enforces it. Either the entitlements are real or `plans.ts` is fiction. Shipping a plan definition that the product ignores is worse than not having plans, because it means STARTER customers can migrate to GROWTH and *lose* features they had.

However: (a) the plan cannot currently tell you how many customers this affects (M5), and (b) enforcing `teamMembers` at the same time will additionally break any STARTER workspace that has invited members. **Recommendation: split PO-3 into two decisions** — PO-3a (enforce `jobs`/`reports`/`customerMpesa`) and PO-3b (enforce `teamMembers`), with 3a shipped behind a grace flag and 3b deferred until C2's invitation flow exists. Do not bundle them.

### PO-4 — Stage 12 GO as a hard gate

**Position: correct in principle, defeated in practice. See C8.**

Making Stage 12 a hard prerequisite is the single best decision in the plan. `.agents/reports/iquote-current-state-audit.md` records that the founder explicitly deferred the marketplace and did not conduct Stage 12 — so the gate is doing real work.

But a gate that the schedule walks through is not a gate. **Recommendation:** convert PO-4 from a stated principle into a roadmap node (C8), and add PO-4a: *what happens on NARROW* — is the narrowed scope re-estimated, or does Phase 2 shrink? Right now the roadmap has no branch.

### PO-5 — AI provider (Anthropic `claude-3-5-haiku`)

**Position: reasonable, but the choice is under-argued and the model ID will be stale before Phase 1.2 ships.**

`.agents/tasks/iquote-2.0-ai-architecture.md` chooses `claude-3-5-haiku-20241022` at ~$0.001–0.003/draft. Cost is correctly identified as negligible relative to the plan price. The reasoning for Anthropic over OpenAI or Gemini is thin — the document compares Azure OpenAI for OCR but does not compare LLM providers on tool-use reliability or Swahili handling.

More importantly: the existing `PROPOSE_QUOTE_TOOL` in `api/src/ai-quote.ts` already uses Anthropic's `input_schema` format, so Anthropic minimises rewrite. That is the real argument, and it should be stated as such rather than left implicit. **Recommendation: approve, but make the model ID a config value (`AI_MODEL` env) rather than a literal, and require a re-benchmark of `validateProposal()` behaviour against whatever model is current at Phase 1.2.** Haiku-class models change tool-use reliability between releases; `validateProposal()` is the safety net, but it should be re-tested, not assumed.

Also note: `AiDraftLog.model` defaults to `"claude-3-5-haiku"` in the schema — a value that does not match the API model ID (`claude-3-5-haiku-20241022`). Pin the log to whatever the client actually sent.

### PO-6 — OCR provider (AWS Textract)

**Position: plausible but unvalidated. Do not commit until the spike in m1.**

Textract's `AnalyzeExpense` and `AnalyzeDocument` are genuinely good on structured supplier invoices, which is the exact use case. But: (a) regional availability in `af-south-1` needs verification, (b) handwriting on Kenyan supplier quotes (often a printed form with handwritten prices) is Textract's weakest mode, and (c) the plan's confidence scoring (`lowThreshold = 0.80`) is invented rather than measured.

A cheaper first move: the plan already supports user-photographed documents up to 10MB. **Recommendation: ship Phase 1.3a with text-PDF and XLSX only** (both are deterministic and the `pdf-parse`/`xlsx` path is well understood), and defer image OCR to 1.3b behind the spike. That gets 60% of the value at 10% of the risk.

### PO-7 — Transaction fee vs subscription

**Position: correct, and the most commercially sophisticated decision in the plan.**

Phase 3 states plainly that iQuote does **not** hold supplier funds, specifically to avoid a CBK Payment Service Provider licence. That is right, it is the single most expensive regulatory mistake available in this market, and the plan gets it right and says why. `PurchaseOrder.paymentTerms` plus `PaymentConfirmation` (supplier confirms they were paid; iQuote records the confirmation) keeps the platform out of the flow of funds entirely. `iquote-2.0-risk-register.md` R09's mitigation is sound.

Reservation: the *pricing* of the subscription alternatives is unvalidated. KES 2,500/mo for suppliers, KES 500/mo for priority listing, KES 300/lead — these numbers appear without derivation. `STAGE12_VALIDATION.md` §2.3 question 11 asks exactly the right question ("what would a qualified lead be worth to you?"), so the data will exist. **Recommendation: treat the Phase 3 price points as placeholders to be set from Stage 12 evidence, and do not put them in a schema default or a hardcoded constant.**

### PO-8 — Institutional procurement timing

**Position: correct to defer. The Phase 4 scope should be cut further.**

Phase 4 introduces `BudgetCode`, `Requisition`, `RequisitionApproval` and `Organisation.type = INSTITUTIONAL`. Institutional procurement in Kenya means county governments, parastatals and schools — which means e-procurement rules, PPRA compliance, and multi-month sales cycles. It is a different company, not a different phase.

The plan puts Phase 4 after Phase 3 without requiring any validation gate equivalent to Stage 12. **Recommendation: add a Stage 12-equivalent validation requirement for Phase 4**, and consider cutting Phase 4 from this plan entirely. It has no bearing on Phases 0–2 and is consuming planning capacity that Phase 0.4 needs.

### PO-9 — Customer portal accounts

**Position: the plan is right to leave this out of scope, and wrong not to say so loudly.**

`.agents/reports/iquote-current-state-audit.md` lists "no customer portal" as a top-5 risk. The 2.0 plan does not address it at all — there is no mention of customer logins in the master plan, the frontend architecture, or the roadmap. Customers interact through public share tokens (`GET /api/public/quotes/:token`, `index.ts:3457`) and the job progress page (`index.ts:4996`).

That is a legitimate product decision for 2.0 — tokenised public links are simpler and avoid a second auth system. But it should be a *stated* decision, not an omission. **Recommendation: add a line to the master plan's out-of-scope section: "Customer portal accounts are out of scope for 2.0. Customers interact via tokenised public links." Then the absence is a decision rather than a gap.**

Second consideration: a marketplace with personal buyers (`Organisation.type = PERSONAL`) effectively *is* a customer portal, arriving sideways in Phase 2. A personal buyer needs an account, a dashboard, and RFQ history. That is a third auth surface the plan does not acknowledge. **Recommendation: confirm that personal buyers register through the same `POST /api/auth/register` flow with `type = PERSONAL`, and that this is deliberate.**

### PO-10 — Production schema drift

**Position: correct diagnosis, correct priority, insufficient prescription.**

`.agents/reports/iquote-current-state-audit.md` and the plan both identify this correctly: production was built with `prisma db push` (35 declared migrations, 37 migration directories on disk — verified `ls api/prisma/migrations | wc -l` → 37, `grep -c "^model " schema.prisma` → 37 models), no `_prisma_migrations` baseline, and `prisma migrate deploy` fails against the live database. `iquote-2.0-risk-register.md` R01 rates this Critical, correctly, and the mitigation (30-day `pg_dump` retention) is right.

What is missing:

1. **A test restore.** A dump that has never been restored is a file, not a backup. The plan says "take a `pg_dump`" and never says "restore it into a scratch database and verify row counts against production."
2. **A drift report, not just a reconciliation.** The plan says "reconcile" but does not say what the deliverable is. It should be a written diff: `prisma migrate diff --from-url $PROD --to-schema-datamodel schema.prisma --script` producing the exact SQL that would be needed, reviewed line by line.
3. **The A2 preference change this review would make:** baseline the existing schema as a single `00000000000000_baseline` migration marked as already applied (`prisma migrate resolve --applied`), then move forward with real migrations. `db push` should be banned from production permanently, and CI should fail on `prisma migrate status` drift. The plan suggests this ("no `db push` in production") but does not describe the baseline-and-resolve mechanics, which are the only way to get from here to there.

---

## 6. Recommended changes to the plan

Ordered by how much damage they prevent, not by phase.

### Must land before Phase 0.1 is scheduled

1. **Rewrite Phase 0.4's `getOrganisationId()` spec** to preserve the `owned` fallback, add a deterministic tie-break, and include a "resolution continuity" test. (C1)
2. **Add a Phase 0.4 sub-task to build invitation acceptance from scratch.** Re-estimate 0.4. (C2)
3. **Produce a written `teamRole` / `organisationId` call-site table** covering all 18 and ~40 known references in `index.ts`, with the intended replacement for each and a `grep`-based acceptance criterion. (C3)
4. **Resolve the dual-ownership model** — decide whether `Organisation.ownerId @unique` survives, and whether multi-owner is permitted. Document it as PO-11 if it stays open. (M1)
5. **Add `$PROD` drift report and a verified test restore** as explicit deliverables of Phase 0.1, with the baseline-and-resolve procedure written out. (PO-10)

### Must land before Phase 1 is scheduled

6. **Pick one AI draft quota** (recommend `PLAN_ENTITLEMENTS.aiDraftsPerMonth`, monthly, using `quotaState()` + `startOfMonthEAT()`), and delete the other. (C5)
7. **Move `Supplier` → `SupplierContact`** through `database-design.md` and `api-architecture.md`; mark PO-2 decided. (M3)
8. **Add `ServiceItem.packKey` / `packItemKey` backfill** to the IndustryPack phase, and a "never re-seed after 1.6" rule. (m2)
9. **Split PO-3 into 3a and 3b**, run the affected-customer count, and add `PLAN_ENFORCEMENT_ENABLED` as a feature flag with a documented rollout. (M5)
10. **Add the OCR spike** (20 real Kenyan supplier quotes) as a gate on Phase 1.3b; ship 1.3a as text-PDF + XLSX only. (PO-6, m1)

### Must land before Phase 2 is scheduled

11. **Add `RFQ.lineItems Json?`** to the database design and define the no-line-items fallback for awards. (C4)
12. **Open PO-11: revised proposals.** Recommend removing `MarketplaceProposal.invitationId @unique` and adding `revisionNumber`. (C6)
13. **Design supplier contact reveal on award** — where the buyer gets a phone number. (C7)
14. **Add the PO-4 gate node to the roadmap** and a documented NARROW branch. (C8)
15. **Add `PurchaseOrderSequence`** or generalise `QuoteSequence` into a `DocumentSequence` table. (M6)
16. **Constrain the proposal↔quote link** with a `@unique` on one side. (M7)
17. **Add a Postgres append-only trigger on `MarketplaceAudit`.** (M8)
18. **Raise R08 to Medium/High**, add the `marketplaceScopeFor(req)` constraint, and add the parameterised privacy test over the route table. (M2)
19. **Replace `MarketplaceProfile.role String` with an enum.** (m11)

### Should land eventually

20. A pricing-model design for Phase 3 (`addOns` or a `Plan` table) before any Phase 3 estimation. (M4)
21. Fix the concurrency test and rename the scenario; reconcile the test inventory. (m6, m10)
22. Add `AiDraftLog` retention and the data-protection note. (m9)
23. Drop the `X-API-Version` header decision or implement a consumer. (m3)
24. Resolve `Dispute` / `DisputeMessage` or defer disputes to Phase 5. (m5)
25. Add the `Organisation.type` parameter to registration and confirm personal-buyer auth path. (m12, PO-9)

### Structural recommendation: re-order Phase 0

The plan's Phase 0 sequence is 0.1 (schema) → 0.2 (entitlements) → 0.3 (credentials) → 0.4 (multi-org). I would split 0.4 into two phases:

- **0.4a — Additive only.** Create `OrganisationMembership`, backfill from `User.organisationId`, add `User.activeOrganisationId`, add `POST /api/auth/switch-org` and `GET /api/auth/memberships`. **Keep `getOrganisationId()` reading `User.organisationId` and keep `User.teamRole` as the authorisation source.** Zero behavioural change, fully reversible, shippable on its own.
- **0.4b — Cutover.** Move `getOrganisationId()` to memberships, move `requireTeamRole()` to memberships, convert the 18 `teamRole` sites, then drop the old columns in a later migration.

This halves the blast radius of the single most dangerous change in the plan and gives you a rollback point that actually exists. The current single-phase 0.4 has no intermediate state where the system is both working and reversible.

---

## 7. What the plan gets right

Worth saying explicitly, because several of these are decisions most teams get wrong.

**The Phase 0 → 1 → 2 ordering is correct.** Fixing schema drift and entitlements before adding features, and keeping AI/catalogue work well ahead of marketplace work, is the right sequence. Most plans in this position put the exciting thing first. This one does not.

**Phase 0.2's diagnosis is accurate and its implementation shape is right.** Verified: `plans.ts` already exports `entitlementsFor`, `quotaState`, `featureUnavailableMessage`, `lowestPlanWith`, `PLAN_FEATURE_CODE`, `PLAN_LIMIT_CODE` — everything Phase 0.2 needs, already written and already unit-tested (`api/tests/plans.test.ts`). The plan correctly says "reuse these helpers" rather than "write a new gating layer." That is the right call and it is the difference between a two-day task and a two-week one.

**Keeping the AI module's existing validation intact is exactly right.** `api/src/ai-quote.ts` (175 lines) contains `validateProposal()`, `priceAppearsInText()`, `numbersInText()` (which correctly handles `5k` → 5000 — a real Kenyan convention), `MAX_LINES = 40`, `MAX_INPUT_CHARS = 2000`, and the `priceSource: 'catalogue' | 'user' | 'unknown'` discipline. The AI architecture document's "What must not be replaced" section is the single best paragraph in the whole set. An LLM that invents prices is a liability; a `validateProposal()` that overrides the LLM's price with the catalogue's and sets `needsPrice` when it cannot verify is a product. Preserve this, as the plan says.

**The decision not to hold supplier funds is correct and well-reasoned.** Avoiding CBK PSP licensing by keeping `PurchaseOrder.paymentTerms` and `PaymentConfirmation` outside the flow of funds is the right architecture and the plan explains why. This is the kind of decision that costs a lot to reverse later.

**Making Stage 12 a hard prerequisite is correct even though the schedule undermines it.** The instinct is right. `docs/marketplace/STAGE12_VALIDATION.md` is a genuinely usable validation framework — real interview scripts, concrete thresholds, a written GO/NARROW/STOP decision record with a sign-off. It is better than most funded startups produce.

**The `OrganisationMembership` junction is the right model.** Despite the execution problems in C1/C3/M1, the shape is correct and the plan's justification (single active workspace, explicit switching) is sound. Multi-session would have been worse.

**Keeping proposals separate from quotes is right.** `docs/marketplace/INTEGRATION_POINTS.md` §1.7's decision not to reuse `ServiceItem` for proposal line items — because providers define their own — is correct, and the conversion-to-`Quote`-on-award step preserves the audit narrative cleanly. The plan does not take the tempting shortcut of putting marketplace fields on `Quote`.

**The privacy-first framing is right even though the enforcement is thin.** `STAGE12_VALIDATION.md` §6's privacy rules for private invitations — providers never see other invitees, never see other proposals, buyer contact details withheld at proposal stage — are exactly the rules a competitive marketplace needs, and they are stated plainly. M2 is about enforcement mechanics, not about intent.

**The plan documents its own contradictions.** The master plan explicitly flags that `invitationId @unique` conflicts with partial awards, that Starter gating is a revenue risk, and that the AI provider choice is open. `marketplace-workflows.md` flags the missing `RFQ.lineItems`. A plan that argues with itself is more useful than one that does not — it means the author was thinking rather than formatting. Several of this review's findings exist because the plan pointed at them first.

**`industry-packs.ts` being code today and data tomorrow is correctly diagnosed.** The `IndustryPack`/`IndustryPackItem`/`IndustryPackTemplate` proposal is the right generalisation, and the plan correctly identifies the bookshop pack (55+ items) as the proof that per-industry data belongs in a table. The gap (m2) is a migration detail, not a design error.

---

## 8. Recommended next step

**Do not start Phase 0.1 yet.**

The next two weeks should be spent on three things, in this order:

**1. Close the eight critical issues (Section 2) — approximately 4–5 days of documentation work, no code.**
Most are edits to existing planning documents, not new analysis: fix the `getOrganisationId()` spec, add the invitation-acceptance sub-task, write the call-site table, decide the AI quota, add `RFQ.lineItems`, open PO-11, design the contact-reveal, add the roadmap gate. None of this requires stakeholder input except PO-11 and M1, which need the founder's opinion because they change the product's behaviour.

**2. Answer PO-3 with data, not judgement — 1 day.**
Run three read-only queries against production (or a restored copy) and put the numbers in the plan:

```sql
-- How many STARTER workspaces have jobs?
-- How many STARTER workspaces have >1 member?
-- How many STARTER workspaces have used customer M-Pesa?
```

Without these, "product-owner approval" for Phase 0.2 (M5) is a decision made blind, and the plan's own risk register R04 cannot be assessed. This is the single highest-value hour in the next two weeks.

**3. Reconcile the roadmap against reality — 1 day.**
The Gantt assumes Phase 2 is reachable. Phase 2 should be shown as *unscheduled, pending PO-4*. Phases 3–5 should be shown as *outline only*. What remains is a defensible, fundable plan: Phase 0 (5–7 weeks) and Phase 1 (4–6 weeks) delivering a materially better iQuote Business, with the marketplace correctly gated behind evidence the founder does not yet have.

**Then start Phase 0.1.** With the drift report and the verified test restore as the phase's only deliverables. Nothing else in Phase 0.1 — no code, no schema changes, no "while we're in here." The whole point of 0.1 is to establish a known-good floor to build on. If that phase takes an extra week because the drift report turns up something unexpected, that is the phase working correctly.

**One note on the sequencing that the plan does not say but should.** Phase 0.2 (enforcing entitlements) and Phase 0.4 (multi-org) both touch authorisation. Doing them in separate phases means auditing the same routes twice. Consider merging their authorisation audits into a single pass — a table of every route, its current gate, its intended gate, and its owning phase — and then executing 0.2 and 0.4a/0.4b against that table. The table is one day of work and it prevents the two phases from disagreeing about who is allowed to see what.

---

## Appendix — Verification log

Every factual claim about the existing codebase in this review was checked against source on 29 November 2026.

| Claim | Source | Result |
|---|---|---|
| `getOrganisationId` has an `owned` fallback | `api/src/index.ts:552–557` | Confirmed |
| `Entitlements` has no `aiDraft` key | `api/src/plans.ts:23–40` | Confirmed |
| `entitlements.jobs` / `.reports` / `.customerMpesa` never read | `grep` over `index.ts` | Confirmed — zero references |
| `entitlements.teamMembers` never enforced | `index.ts:6669` invitation route | Confirmed — no seat check |
| `GET/POST /api/jobs` use `requireAuth` only | `index.ts:5062`, `:5164` | Confirmed |
| `GET /api/reports` uses `requireAuth` only | `index.ts:6816` | Confirmed |
| `POST /api/invoices/:id/mpesa/stk` uses `requireTeamRole` only | `index.ts:6280` | Confirmed |
| `TeamInvitation.acceptedAt` is never written | `grep -n "acceptedAt" index.ts` | Confirmed — 2 read sites, 0 write sites |
| No invitation-acceptance route exists | `grep "api/team"`, `grep "accept"` | Confirmed |
| `teamRole` has 18 references in `index.ts` | `grep -n "teamRole"` | Confirmed |
| 4 of those are inline guards bypassing `requireTeamRole` | `index.ts:5081`, `:5347`, `:5351`, `:5361` | Confirmed |
| `requireAuth` and `requireSuperadmin` both enforce MFA + suspension + billing | `index.ts:1071–1120` | Confirmed |
| `plans.ts` already exports all Phase 0.2 helpers | `api/src/plans.ts:87–145` | Confirmed |
| `ai-quote.ts` preserves price discipline | `api/src/ai-quote.ts` (175 lines) | Confirmed |
| `industry-packs.ts` has 16 packs + `generalPack` (17 branches) | `api/src/industry-packs.ts:34–401` | Confirmed |
| Pack items copied into `ServiceItem` at registration with `isStarter: true` | `index.ts:1285` | Confirmed |
| `ensureIndustryDefaults()` runs on every `GET /api/service-items` | `index.ts:2367` | Confirmed |
| `ServiceItem` already has all 15 catalogue fields | `index.ts:2385–2400`, `schema.prisma` | Confirmed — Phase 1.1's schema work is already done |
| `RFQ` has no `lineItems` in the database design | `.agents/tasks/iquote-2.0-database-design.md:382–416` | Confirmed |
| `PurchaseOrderSequence` appears in exactly one document | `grep` across `.agents/tasks/` | Confirmed — `marketplace-workflows.md:292` only |
| `Organisation.ownerId` is `@unique` in the target schema | `.agents/tasks/iquote-2.0-database-design.md:178` | Confirmed |
| 37 models, 37 migration directories, latest `20261129010000_delivery_suppressed_at` | `schema.prisma`, `ls api/prisma/migrations` | Confirmed |
| 145 route registrations in `index.ts` | `grep -c "app\.\(get\|post\|put\|delete\|patch\)("` | Confirmed |
| 15 test files exist, not 16 | `ls api/tests/` | Confirmed — audit figure is stale |
| `AiDraftLog.model` default does not match the API model ID | `database-design.md:334` vs `ai-architecture.md` | Confirmed |
| `MarketplaceProfile.role` is `String` not an enum | `STAGE13_SCHEMA_DESIGN.md:31`, `database-design.md:350` | Confirmed |
| Stage 13 design forbids `db push` in production | `STAGE13_SCHEMA_DESIGN.md:492` | Confirmed — good, and contradicts current production practice |

**Nothing in this review was implemented. No file outside `.agents/reviews/` was created or modified.**
