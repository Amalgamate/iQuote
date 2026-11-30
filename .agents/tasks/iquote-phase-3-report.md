# iQuote Phase 3 — Institutional Procurement: Build Report

## Summary

Phase 3 adds full institutional procurement workflow including budgets, requisitions, multi-level approvals, and RFQ conversion. Everything is scoped to the authenticated user's organisation.

---

## What Was Built

### 1. Schema (api/prisma/schema.prisma)

Four new models added:

- **InstitutionProfile** — links 1:1 to Organisation; stores type, registration, department, annual budget, approval levels
- **ProcurementBudget** — per-institution budget periods with spent tracking
- **ProcurementRequisition** — procurement requests with status workflow (DRAFT → PENDING_APPROVAL → APPROVED/REJECTED → ORDERED)
- **ProcurementApproval** — per-level approval records with comments and decision timestamps

Two back-relations added:
- `Organisation.institutionProfile InstitutionProfile?`
- `RFQ.requisitions ProcurementRequisition[]`

### 2. Migration

File: `api/prisma/migrations/20261202010000_institutional_procurement/migration.sql`

Creates all 4 tables with indexes and foreign key constraints. Applied with `npx prisma migrate deploy`.

### 3. Backend Endpoints (api/src/index.ts)

13 endpoints, all under `requireAuth`, all queries scoped to `organisationId`:

**Institution Profile:**
- `GET /api/institution/profile` — fetch profile
- `POST /api/institution/profile` — create profile; 409 if already exists
- `PUT /api/institution/profile` — update profile

**Budgets:**
- `GET /api/institution/budgets` — list with computed `remaining = totalAmount - spentAmount`
- `POST /api/institution/budgets` — create budget
- `GET /api/institution/budgets/:id` — get single budget

**Requisitions:**
- `GET /api/institution/requisitions` — list; filterable by `?status=`, `?priority=`, `?budgetId=`
- `POST /api/institution/requisitions` — create; auto-creates ProcurementApproval level 1 from request user
- `GET /api/institution/requisitions/:id` — full detail including approvals and budget
- `POST /api/institution/requisitions/:id/submit` — DRAFT→PENDING_APPROVAL; validates title + lineItems
- `POST /api/institution/requisitions/:id/approve` — `requireTeamRole('ADMIN', 'OWNER')`; advances or completes approval chain
- `POST /api/institution/requisitions/:id/reject` — `requireTeamRole('ADMIN', 'OWNER')`; requires comments
- `POST /api/institution/requisitions/:id/convert-to-rfq` — APPROVED only; creates RFQ from lineItems; links rfqId; deducts estimatedAmount from budget.spentAmount via `roundMoney()`; sets status ORDERED

### 4. Frontend (web/src/ProcurementPanel.tsx)

Self-contained panel following `SuppliersPanel.tsx` pattern. Four tabs:
- **Overview** — stat cards (annual budget, approval levels, currency)
- **Requisitions** — list table + create modal + detail modal with approval chain (Level 1 ✅ Level 2 ⏳)
- **Budgets** — list table with progress bars (`spentAmount / totalAmount`) + create modal
- **Settings** — institution type, registration, department, annual budget, approval levels form

Action buttons by status:
- DRAFT → "Submit for Approval"
- PENDING_APPROVAL (ADMIN/OWNER only) → "Approve" + "Reject"
- APPROVED → "Convert to RFQ"

### 5. QuoteWorkspace.tsx Wiring

- Added `'procurement'` to `Page` union type
- Imported `ProcurementPanel`
- Added heading entry `'procurement' ? 'Procurement'`
- Added nav item in Workspace group (after Suppliers): `▧ Procurement`
- Added page render: `{page === 'procurement' && <ProcurementPanel user={user} />}`

### 6. Tests (api/tests/procurement.test.ts)

8 tests, all passing:

1. POST /api/institution/profile creates profile
2. POST /api/institution/budgets creates budget (bonus test, budget used by others)
3. POST /api/institution/requisitions → level-1 approval auto-created
4. submit → PENDING_APPROVAL
5. approve level 1 of 2 → still PENDING_APPROVAL, level 2 created
6. approve level 2 → APPROVED
7. reject → REJECTED (fresh requisition)
8. convert-to-rfq → RFQ created, rfqId linked, budget spentAmount updated
9. Org B cannot read Org A's requisitions (tenant isolation)

---

## Verification Results

| Check | Result |
|---|---|
| `npx prisma migrate deploy` | ✅ 6 pending migrations applied including phase 3 |
| `npx prisma generate` | ✅ Prisma client regenerated |
| `npx tsc --noEmit` (api) | ✅ No errors (pre-existing errors in uncommitted phase 2.7 code excluded) |
| `npx tsc --noEmit` (web) | ✅ No errors |
| `npm test` (api) | ✅ 243 tests passed, 24 test files, 0 failures |

---

## Files Changed

- `api/prisma/schema.prisma` — 4 models added, 2 back-relations added
- `api/prisma/migrations/20261202010000_institutional_procurement/migration.sql` — new
- `api/src/index.ts` — 13 procurement routes added
- `api/tests/procurement.test.ts` — new (8 tests)
- `web/src/ProcurementPanel.tsx` — new
- `web/src/QuoteWorkspace.tsx` — Page type, import, heading, nav item, render wired
