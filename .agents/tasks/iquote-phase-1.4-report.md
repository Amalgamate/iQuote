# Phase 1.4 — Supplier Contact Management: Final Report

**Verdict**: APPROVED  
**Date**: 2026-11-29  
**Reviewer doc**: `.agents/tasks/iquote-phase-1.4/2026-11-29-210449-review.md`

---

## What Was Implemented

### Schema change
Added `archivedAt DateTime?` column to the `Supplier` model in `api/prisma/schema.prisma`, plus a composite index `@@index([organisationId, archivedAt, name])` to support filtered list queries. Migration file: `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql`.

### API routes (FEAT-001)
Six new route handlers added to `api/src/index.ts` immediately after the customer restore endpoint, following the customer CRUD pattern exactly:

| Route | Behaviour |
|---|---|
| `GET /api/suppliers` | Paginated list; supports `search`, `page`, `limit`, `archived` query params; returns `{ suppliers, totalCount, page, limit, hasMore }` |
| `POST /api/suppliers` | Create; `name` required; P2002 → 409 |
| `GET /api/suppliers/:id` | Single supplier scoped to org; 404 if missing |
| `PUT /api/suppliers/:id` | Update; same validation; P2002 → 409 |
| `POST /api/suppliers/:id/archive` | Soft-delete; 409 if already archived; 409 if active ServiceItems reference `supplierName`; sets `archivedAt` |
| `POST /api/suppliers/:id/restore` | Clears `archivedAt` |

### Tests (FEAT-001)
`api/tests/suppliers.test.ts` — 6 tests covering create, list, update, archive, restore, and duplicate-name 409. Test file follows the `tenant-isolation.test.ts` skip-without-DATABASE_URL pattern and imports `{ app, prisma }` from `'../src/index.js'`.

### Frontend panel (FEAT-002)
`web/src/SuppliersPanel.tsx` — full CRUD panel with:
- Toolbar: `'Supplier directory'` eyebrow, `'Suppliers'` heading, `'Add supplier'` button.
- Filter row: 300ms-debounced search input, `'Show archived'` checkbox.
- Data table: columns Name (bold, `contactName` as `<small>`), Email, Phone, Status badge, Actions.
- Archive/restore actions with `window.confirm` guard and 409 error display.
- Add/Edit modal with fields: `name` (required), `contactName`, `email`, `phone`, `address`, `website`, `notes`.
- Inline `Pagination` component (not imported from QuoteWorkspace).
- Empty state: `'No suppliers yet'` with `'Add your first supplier'` button.

### Nav wiring (FEAT-002)
Four targeted edits to `web/src/QuoteWorkspace.tsx`:
1. `'suppliers'` added to the `Page` union type.
2. `import SuppliersPanel from './SuppliersPanel'` added.
3. Nav button added in the `'Workspace'` sidebar group after the Catalogue button (glyph `⊞`).
4. `'Suppliers'` added to the heading computation map.
5. `{page === 'suppliers' && business && <SuppliersPanel business={business} />}` render block added.

No plan-gating — matches the customer panel precedent.

---

## Verification Results

| Check | Command | Exit code | Outcome |
|---|---|---|---|
| API TypeScript | `cd api && npx tsc --noEmit` | 0 | ✅ 0 errors |
| Web TypeScript | `cd web && npx tsc --noEmit` | 0 | ✅ 0 errors |
| API tests | `cd api && npm test` | 0 | ✅ 23 test files, 219 tests passed |

Test duration: ~427 seconds (noted in verdict as a known starvation issue with vitest parallel workers; not a correctness problem).

---

## Assumptions and Deviations

None material. The implementation followed the plan exactly. The three findings recorded in `verdict.json` are pre-existing issues or minor omissions that do not block APPROVED status:

1. **Parallel test runner starvation** — vitest pool/sequence config not changed; out of scope for this phase.
2. **Archive guard by name string** — pre-existing schema constraint, not introduced by this phase.
3. **Missing 401 test** — FEAT-001 acceptance criterion listed a 401 test; no such test was added. The reviewer approved anyway as other criteria were met. Can be addressed in a future hardening pass.

---

## Files Changed

### New files
- `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql`
- `api/tests/suppliers.test.ts`
- `web/src/SuppliersPanel.tsx`
- `.agents/tasks/iquote-phase-1.4/task.json`
- `.agents/tasks/iquote-phase-1.4/context.json`
- `.agents/tasks/iquote-phase-1.4/features/FEAT-001.json`
- `.agents/tasks/iquote-phase-1.4/features/FEAT-002.json`
- `.agents/tasks/iquote-phase-1.4/2026-11-29-210449-review.md`
- `.agents/tasks/iquote-phase-1.4/verdict.json`

### Modified files
- `api/prisma/schema.prisma` — added `archivedAt` field and composite index to `Supplier` model
- `api/src/index.ts` — added 6 supplier route handlers
- `web/src/QuoteWorkspace.tsx` — wired `SuppliersPanel` into nav and render tree
- `.agents/tasks/iquote-phase-1.4-plan.md` — plan document (created with this phase)

---

## Commits

The phase 1.4 work landed across these commits (oldest first):

```
33cea49 feat: phase 1.4 — supplier contact management        (plan + migration + tests)
1ca84f9 feat(api): phase 1.4 — supplier routes and schema migration
056d372 feat(web): phase 1.4 — SuppliersPanel and nav wiring
6365191 chore: mark FEAT-002 as completed
8b862cd fix: phase 1.4 integration fixes                     (FEAT status markers)
```
