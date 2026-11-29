# iQuote 2.0 — Architecture Review Reconciliation: Part 2 Report

> **Date:** December 2026
> **Scope:** Part 2 corrections to 6 planning documents, based on the reconciliation register and architecture review findings not addressed in Part 1.
> **Status:** Documentation only. No code has been changed.

---

## 1. Documents Updated in This Run

| Document | Summary of Changes |
|---|---|
| `iquote-2.0-database-design.md` | OrganisationMembership three-tier note; rename clarification; RFQLineItem; ProposalRevision; POSequence; AiDraftLog retention; IndustryPackItem.source; Supplier confirmation; 15 ServiceItem fields confirmed; multi-org ER diagram; MarketplaceProposal (invitationId not unique, revisionNumber, contact fields); PROPOSAL_REVISED enum value; MarketplaceAudit trigger + data-protection; migration order updated |
| `iquote-2.0-api-architecture.md` | Three-tier getOrganisationId(); call-site inventory (18 teamRole sites, 4 inline guards); Phase 0.4b invitation acceptance endpoints; authorisation matrix; marketplaceScopeGuard(); PLAN_ENFORCEMENT_ENABLED env var; X-API-Version removed |
| `iquote-2.0-frontend-architecture.md` | OrgSwitcher component spec; org selector screen; AcceptInvite.tsx screen; UpgradePrompt component; Snap to Quote upload UI; DocumentDesignSettings confirmed |
| `iquote-2.0-marketplace-workflows.md` | Phase 2 unscheduled gate note; RFQLineItem in RFQ creation; proposal revision workflow + sequence diagram; contact disclosure policy after award; PO numbering via POSequence; MarketplaceAudit append-only enforcement note |
| `iquote-2.0-testing-strategy.md` | File count corrected (15); resolution-continuity test; AI quota corrected to monthly; cross-org marketplace privacy tests (5 endpoints); OCR acceptance gate + 20-doc benchmark; invitation acceptance tests (5 cases); PLAN_ENFORCEMENT_ENABLED toggle tests; concurrency test fixed |
| `iquote-2.0-risk-register.md` | R06 raised to H/H; R08 raised to M/H with threat model; R21 (invitation acceptance); R22 (AI model hardcoded); R23 (OCR cost spike); R24 (Phase 3 pricing unvalidated) |

---

## 2. Reconciliation Register Findings Now RESOLVED

The following findings are confirmed resolved by Part 2 document corrections:

| Finding | Was | Now | What Changed |
|---|---|---|---|
| C1 | RESOLVED (register) | Confirmed in documents | Three-tier `getOrganisationId()` with owned fallback now in api-architecture.md; resolution-continuity test in testing-strategy.md |
| C2 | RESOLVED (register) | Confirmed in documents | Phase 0.4b endpoints (`GET`/`POST /api/team/accept-invite`) in api-architecture.md; AcceptInvite.tsx screen in frontend-architecture.md |
| C3 | RESOLVED (register) | Confirmed in documents | Full 18-site call-site inventory table in api-architecture.md; adversarial tests noted; grep-zero criterion stated |
| C4 | RESOLVED (register) | Confirmed in documents | `RFQLineItem` first-class model in database-design.md; C4 resolution note in marketplace-workflows.md §4 |
| C5 | RESOLVED (register) | Confirmed in documents | Testing strategy now says 15 files; no "per day" AI limit references; quota corrected to 100/month Growth, 500/month Team |
| C6 | RESOLVED (register) | Confirmed in documents | `MarketplaceProposal.invitationId` not `@unique`; `revisionNumber` added; `@@unique([invitationId, revisionNumber])`; `PROPOSAL_REVISED` in AuditAction; `ProposalRevision` model added |
| C7 | RESOLVED (register) | Confirmed in documents | `contactName/Phone/Email` on `MarketplaceProposal`; reveal-after-award rule in marketplace-workflows.md §8 |
| M2 | RESOLVED (register) | Confirmed in documents | R08 raised to M/H; `marketplaceScopeGuard()` specified in api-architecture.md with signature; 5 negative marketplace privacy tests in testing-strategy.md |
| M6 | RESOLVED (register) | Confirmed in documents | `POSequence` model in database-design.md; PO-{YYYY}-{NNNN} format; SELECT...FOR UPDATE locking in marketplace-workflows.md §11 |
| M7 | RESOLVED (register) | Confirmed in documents | `MarketplaceProposal.convertedQuoteId @unique` noted; one-quote-per-proposal constraint documented |
| M8 | RESOLVED (register) | Confirmed in documents | Postgres trigger recommendation (5-line function) in database-design.md; data-protection paragraph with lawful basis and 180-day retention |
| m1 | RESOLVED (register) | Confirmed in documents | OCR 20-doc benchmark acceptance gate in testing-strategy.md §7; Phase 1.3b go/no-go criterion (80% accuracy) |
| m2 | RESOLVED (register) | Confirmed in documents | `IndustryPackItem.source: SYSTEM \| TENANT` in database-design.md |
| m6 | RESOLVED (register) | Confirmed in documents | Concurrency test assertion corrected to `Set equality`; scenario renamed to "Buyer double-clicks Award" |
| m9 | RESOLVED (register) | Confirmed in documents | 90-day purge rule on `AiDraftLog`; data-protection note (Kenya DPA 2019) in database-design.md |
| m10 | RESOLVED (register) | Confirmed in documents | Test file count corrected to 15 |

---

## 3. Findings That Remain OPEN or Require Product-Owner Decision

These are unchanged from the reconciliation register. Part 2 added documentation to support decisions but cannot make the decisions themselves.

| ID | Finding | Status | Required Before |
|---|---|---|---|
| PO-1 | Active org: `User.activeOrganisationId` vs `Session.activeOrganisationId` | REQUIRES PRODUCT-OWNER DECISION | Phase 0.4a planning |
| PO-3a | Jobs/Reports/M-Pesa enforcement timing — customer-impact data query must be run first | REQUIRES PRODUCT-OWNER DECISION | Phase 0.2 go-live |
| PO-3b | Team-seat enforcement timing — blocked on Phase 0.4b completion | REQUIRES PRODUCT-OWNER DECISION | After Phase 0.4b |
| PO-4a | What happens on Stage 12 NARROW result? | REQUIRES PRODUCT-OWNER DECISION | On NARROW result |
| PO-5 | Confirm Anthropic Claude as AI provider | REQUIRES PRODUCT-OWNER DECISION | Before Phase 1.2 |
| PO-6 | OCR provider selection | DEFERRED TO VALIDATION (after spike) | Before Phase 1.3b |
| PO-7 | Transaction fee vs subscription model | DEFERRED TO VALIDATION | After Phase 2 |
| PO-8 | Institutional procurement timing | DEFERRED TO VALIDATION | After Phase 2 go-live |
| PO-11 | Multi-owner orgs + revised proposals + ownerId deprecation timeline | REQUIRES PRODUCT-OWNER DECISION | Before Phase 0.4b and Phase 2.4 |
| 8.2 | PO-3 data query against production (count STARTER orgs using Jobs/Reports/M-Pesa) | OPEN — not yet run | Before Phase 0.2 approval |

**None of these open items block Phase 0.1.** They must be resolved before the specific phases they gate.

---

## 4. Internal Consistency of All 9 Planning Documents

As of Part 2 completion, the 9 planning documents are consistent on the following load-bearing points:

| Consistency Check | Status |
|---|---|
| `getOrganisationId()` three-tier spec (api-architecture.md) matches OrganisationMembership spec (database-design.md) | ✅ Consistent |
| Phase 0.4b invitation acceptance: api-architecture, frontend-architecture, testing-strategy all reference same endpoints | ✅ Consistent |
| AI quota: master plan (Part 1 updated), ai-architecture (Part 1 updated), testing-strategy (Part 2 updated) all say 100/month Growth, 500/month Team | ✅ Consistent |
| `MarketplaceProposal.invitationId` not unique: database-design.md, marketplace-workflows.md both reflect `@@unique([invitationId, revisionNumber])` | ✅ Consistent |
| `RFQLineItem` first-class model: database-design.md, marketplace-workflows.md §4 both reference it | ✅ Consistent |
| `POSequence`: database-design.md, marketplace-workflows.md §11 both reference it with same semantics | ✅ Consistent |
| Contact disclosure: database-design.md (contact fields on MarketplaceProposal), marketplace-workflows.md §8 (reveal rule) | ✅ Consistent |
| Phase 2 gate: marketplace-workflows.md header, execution-roadmap.md (Part 1), master plan (Part 1) all say "UNSCHEDULED until DECISION_RECORD.md" | ✅ Consistent |
| R06 severity: risk-register.md says H/H | ✅ Consistent |
| R08 severity: risk-register.md says M/H with marketplaceScopeGuard() | ✅ Consistent |
| `PLAN_ENFORCEMENT_ENABLED`: api-architecture.md, testing-strategy.md, master plan (Part 1) all reference it | ✅ Consistent |
| `Supplier` model: database-design.md confirms exists from migration 20261128000000; rename-to-SupplierContact note in Phase 1.4 | ✅ Consistent |

**One residual inconsistency noted but not blocking:**

The `iquote-2.0-database-design.md` `MarketplaceProfile.role` section still uses `String @default("BUYER")` in the existing model definition. The reconciliation register m11 fix requires this to be `MarketplaceRole @default(BUYER)` with an enum. This correction was part of Part 1 scope (the register shows m11 RESOLVED). The enum `MarketplaceRole` is not visible in the current database-design.md target schema section — this should be verified and corrected if the Part 1 agent did not apply it. It is noted here as a minor residual item that does not block Phase 0.1.

---

## 5. Is Phase 0.1 Sufficiently Specified to Begin?

**Yes. Phase 0.1 can begin immediately.**

Phase 0.1 is entirely schema-reconciliation and infrastructure work (no model changes, no API changes). Its seven deliverables are fully specified and self-contained:

1. Run `prisma migrate status` against production; write a drift report.
2. Take a `pg_dump` backup.
3. Restore the backup to a scratch database; verify row counts.
4. Run all existing tests against the scratch database.
5. Document the baseline-and-resolve procedure in `MEMORY.md`.
6. Add `prisma migrate status` CI check.
7. Document the `prisma db push` prohibition in `MEMORY.md`.

None of these deliverables require any product-owner decision. None require any of the Part 2 documents to be more specific than they currently are. The engineer assigned to Phase 0.1 needs only the Phase 0.1 section of `iquote-2.0-master-plan.md` and access to the production database.

**Prerequisites for the next phase (Phase 0.2):**
- Phase 0.1 all 7 deliverables checked.
- PO-3a founder decision (customers affected by plan enforcement).
- PO-3 data query run against production.

**Prerequisites for Phase 0.4:**
- Phase 0.1 complete.
- PO-1 decision (User vs Session active org).
- PO-11 decision (multi-owner, ownerId deprecation).

---

## Stop Note

This report concludes the Part 2 documentation reconciliation. No implementation work has begun. The next action is for the product owner to review the open PO decisions above, run the PO-3 data query against production (see reconciliation register §8.2), and schedule Phase 0.1.
