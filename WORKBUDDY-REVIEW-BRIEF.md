# iQuote 2.0 — Work Buddy Architecture Review Brief

## What This Is

A set of architecture and implementation planning documents for the next major evolution of iQuote, produced by Kiro after a comprehensive audit of the existing codebase.

**Your task:** Review these plans as a Principal Software Architect. Identify architectural mistakes, contradictions, missing detail, risks, and anything that would cause problems during implementation. This is a pre-implementation review — nothing has been built yet.

**Do not implement anything. Do not modify source code.**

---

## Background

iQuote is a working SaaS quotation platform for African SMEs, deployed at `iquote.trendscore.co.ke`. It currently supports quote creation, jobs, invoicing, M-Pesa payments, teams, reports, and 16 industry packs. The full current-state audit is in `.agents/reports/`.

The product is now evolving into a multi-industry quotation, procurement and supplier-discovery marketplace with three experiences:

1. **iQuote Business** — existing workspace, enhanced
2. **iQuote Market** — multi-supplier RFQ marketplace (new)
3. **iQuote Procurement** — institutional procurement workflows (new)

---

## Project Root

All files are under:
`c:\Amalgamate\Projects\Trends CORE Apps\iQuote\`

---

## Documents to Review

### Audit Reports (read first — establish the baseline)
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reports\iquote-current-state-audit.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reports\iquote-database-architecture.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reports\iquote-api-inventory.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reports\iquote-feature-matrix.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reports\iquote-expansion-readiness.md`

### Planning Documents (what you are reviewing)
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-master-plan.md` ← primary
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-database-design.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-api-architecture.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-frontend-architecture.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-marketplace-workflows.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-ai-architecture.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-testing-strategy.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-execution-roadmap.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\tasks\iquote-2.0-risk-register.md`

### Existing Marketplace Design (referenced by the plan)
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\docs\marketplace\STAGE13_SCHEMA_DESIGN.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\docs\marketplace\STAGE12_VALIDATION.md`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\docs\marketplace\INTEGRATION_POINTS.md`

### Key Source Files (inspect to verify plan accuracy)
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api\prisma\schema.prisma`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api\src\ai-quote.ts`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api\src\plans.ts`
- `c:\Amalgamate\Projects\Trends CORE Apps\iQuote\api\src\industry-packs.ts`

---

## What to Look For

### Architecture correctness
- Does the proposed `OrganisationMembership` junction table design correctly handle all existing auth paths?
- Is the distinction between tenant-scoped `Supplier` (contact book) and cross-tenant `MarketplaceProfile` handled cleanly?
- Does the multi-org migration strategy (backfill + `activeOrganisationId` pointer) correctly preserve existing sessions?
- Is the marketplace privacy model (suppliers cannot see each other's proposals) enforceable with the proposed schema?

### Plan completeness
- Are the 10 Product-Owner decisions (PO-1 through PO-10) correctly identified — and are there others the plan missed?
- Is the Phase 0 → 1 → 2 ordering correct, or should anything be reordered?
- Are there missing database models, missing API endpoints, or missing frontend screens?
- Is the AI/OCR architecture realistic for the Kenyan market and use case?

### Risk assessment
- Is the production schema drift (PO-10) as serious as flagged?
- Are there security risks in the marketplace design (data leakage between competing suppliers)?
- Are there financial/regulatory risks specific to Kenya (M-Pesa, NCBA, data protection)?

### Commercial viability
- Does the subscription + optional transaction fee model make sense?
- Is the Stage 12 demand validation requirement (before any marketplace build) the right gate?

### Contradictions to verify
- `User.organisationId` 1:1 → junction table migration — is the proposed resolution correct?
- Two `Supplier` concepts — is renaming the existing one `SupplierContact` the right call?
- Starter plan entitlement enforcement gap — how urgent is this?
- Stage 12 demand validation not yet conducted — should this block Phase 2?

---

## Deliverable

Produce your review report at:

`c:\Amalgamate\Projects\Trends CORE Apps\iQuote\.agents\reviews\iquote-2.0-architecture-review.md`

(Create the `.agents\reviews\` directory if it does not exist.)

Structure the report as:

1. **Overall verdict** — Approve / Approve with conditions / Rework required
2. **Critical issues** — anything that would cause the implementation to fail or create serious technical debt
3. **Major findings** — significant gaps, risks, or architectural mistakes
4. **Minor findings** — improvements and clarifications
5. **Your view on each of the 10 product-owner decisions (PO-1 through PO-10)**
6. **Recommended changes to the plan** — specific and actionable
7. **What the plan gets right** — what should be preserved as-is
8. **Recommended next step** — what should happen immediately after this review

---

## Important Notes

- Reference actual file paths, model names, and endpoint paths in your findings
- Do not invent functionality that does not exist in the source code
- Do not start implementing anything
- If you find the plan is good enough to proceed, say so clearly
- The product owner needs an honest assessment, not a polished summary

---

*Brief prepared by Kiro — November 2026*
