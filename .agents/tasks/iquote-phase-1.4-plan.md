# Implementation Plan — Phase 1.4: Supplier Contact Management

## Context

- **Backend**: single-file Express server at `api/src/index.ts` (TypeScript ESM). All routes use `requireAuth` + `getOrganisationId(user.id)` for org scoping. Customer CRUD (lines 2197–2367) is the canonical pattern to replicate exactly.
- **Schema**: `Supplier` model already exists in `api/prisma/schema.prisma` with `name`, `contactName`, `email`, `phone`, `address`, `website`, `notes`, `active`. Missing `archivedAt DateTime?`.
- **Tests**: vitest + supertest in `api/tests/`. Import `{ app, prisma }` from `'../src/index.js'`. Skip pattern: `const TEST_DB = Boolean(process.env.DATABASE_URL)`.
- **Frontend**: panel components in `web/src/` (TeamPanel.tsx pattern). QuoteWorkspace.tsx holds the `Page` type, sidebar nav, heading map, and renders panels inline.
- **Plan gating decision**: no plan entitlement check on supplier API endpoints. Customers have no backend gating; suppliers follow the same pattern. Nav item is visible on all plans.

---

## FEAT Decomposition

This work decomposes into two independent features. FEAT artifacts live under
`.agents/tasks/iquote-phase-1.4/`. FEAT-002 depends on FEAT-001 (the API must exist
before the panel can call it), so they execute sequentially.

---

- [ ] 1. **FEAT-001 — Backend** (see `.agents/tasks/iquote-phase-1.4/features/FEAT-001.json`)

      Add `archivedAt DateTime?` to the Supplier model in `api/prisma/schema.prisma` and add
      `@@index([organisationId, archivedAt, name])`. Create
      `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql` with:
      ```sql
      ALTER TABLE "Supplier" ADD COLUMN "archivedAt" TIMESTAMP(3);
      ```
      Run `npx prisma generate` to validate the schema. Add six route handlers to
      `api/src/index.ts` immediately after `app.post('/api/customers/:id/restore', …)`:

      a. `GET /api/suppliers` — paginated list (search, page, limit, archived filter)
         Returns `{ suppliers, totalCount, page, limit, hasMore }`

      b. `POST /api/suppliers` — create; `name` required; catch P2002 → 409

      c. `GET /api/suppliers/:id` — single supplier scoped to org; 404 if missing

      d. `PUT /api/suppliers/:id` — update; same validation as POST; catch P2002

      e. `POST /api/suppliers/:id/archive` — soft delete; 409 if already archived;
         409 if active ServiceItems reference `supplierName`; sets `archivedAt: new Date()`

      f. `POST /api/suppliers/:id/restore` — clears `archivedAt`

      Create `api/tests/suppliers.test.ts` following the `tenant-isolation.test.ts` pattern.

      **Files**: `api/prisma/schema.prisma`,
      `api/prisma/migrations/20261130010000_supplier_archived_at/migration.sql`,
      `api/src/index.ts`, `api/tests/suppliers.test.ts`

      **Verify**:
      ```
      cd api && npx tsc --noEmit
      cd api && npm test
      ```

- [ ] 2. **FEAT-002 — Frontend** (see `.agents/tasks/iquote-phase-1.4/features/FEAT-002.json`)

      *Depends on FEAT-001.*

      Create `web/src/SuppliersPanel.tsx` following the TeamPanel.tsx/JobsPanel.tsx pattern.
      Props: `{ business: { id: string; name: string; currency: string } }`.

      Component features:
      - Toolbar: eyebrow `'Supplier directory'`, heading `'Suppliers'`, `'Add supplier'` button.
      - Filter row: search input (300ms debounced `useEffect`), `'Show archived'` checkbox.
      - `data-table` inside `table-scroll` inside `workspace-panel`: columns Name (bold,
        contactName as `<small>`), Email, Phone, Status badge (`status-badge status-archived`
        when `archivedAt` set), Actions.
      - Archive action: `window.confirm` → `POST /api/suppliers/:id/archive`; show API error on 409.
      - Restore action: `POST /api/suppliers/:id/restore`.
      - Add/Edit modal: fields `name` (required), `contactName`, `email`, `phone`, `address`,
        `website`, `notes`. Error displayed in modal.
      - Inline `Pagination` function component (do **not** import from QuoteWorkspace); limit=20.
      - Empty state: `'No suppliers yet'` with `'Add your first supplier'` button.

      Wire into `web/src/QuoteWorkspace.tsx` with four targeted edits:

      a. Add `'suppliers'` to the `Page` union type.
      b. Add `import SuppliersPanel from './SuppliersPanel'`.
      c. Add nav button in the `'Workspace'` sidebar-nav-group after the Catalogue button:
         ```tsx
         <button type="button" className={'app-nav-item ' + (page === 'suppliers' ? 'active' : '')}
           onClick={() => changePage('suppliers')}>
           <span className="nav-icon nav-glyph" aria-hidden="true">⊞</span>
           <span>Suppliers</span>
         </button>
         ```
      d. Add `page === 'suppliers' ? 'Suppliers' :` to the `heading` computation.
      e. Add render after the customers section:
         ```tsx
         {page === 'suppliers' && business && <SuppliersPanel business={business} />}
         ```

      No plan-gating. No Growth-plan guard. Matches customer panel precedent.

      **Files**: `web/src/SuppliersPanel.tsx`, `web/src/QuoteWorkspace.tsx`

      **Verify**:
      ```
      cd web && npx tsc --noEmit
      ```

- [ ] 3. **Integration + review loop** (automated in workflow)

      After both FEATs are committed, run full suite and fix any seam issues:
      ```
      cd api && npx tsc --noEmit
      cd api && npm test
      cd web && npx tsc --noEmit
      ```
      A semantic reviewer checks all acceptance criteria and writes
      `.agents/tasks/iquote-phase-1.4/verdict.json` (`APPROVED` / `CHANGES_REQUESTED`).
      Loop repeats (max 3) until `APPROVED`.

- [ ] 4. **Finalize**

      Confirm verdict is `APPROVED`. Write report to
      `.agents/tasks/iquote-phase-1.4-report.md`. Commit all changes:
      ```
      git commit -m "feat: phase 1.4 — supplier contact management"
      ```
      Do **not** push.
